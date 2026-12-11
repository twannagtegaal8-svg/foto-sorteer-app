import { test } from 'node:test';
import assert from 'node:assert/strict';
import { tempDb } from './helpers.ts';
import { loadConfig } from '../src/config.ts';
import { schedulerTick, MISSED_AFTER_MS } from '../src/scheduler.ts';
import type { Db } from '../src/db.ts';
import type { Env } from '../src/agents.ts';

function setup(): { db: Db; env: Env; cleanup: () => void } {
  const { db, dir, cleanup } = tempDb();
  db.prepare("INSERT INTO productions (id, topic, status, stage, created_at, updated_at) VALUES (1, 't', 'running', 'x', 1, 1)").run();
  db.prepare("INSERT INTO videos (id, production_id, file, sha256, status, created_at) VALUES (1, 1, 'a.mp4', 'abc', 'pending_approval', 1)").run();
  db.prepare("INSERT INTO approvals (video_id, decision, sha256, ts) VALUES (1, 'approve', 'abc', 1)").run();
  db.prepare("UPDATE videos SET status = 'approved' WHERE id = 1").run();
  return { db, env: { cfg: loadConfig({}, { dataDir: dir }), db, provider: undefined as never }, cleanup };
}
const pub = (db: Db, status: string, at: number): number =>
  Number(db.prepare("INSERT INTO publications (video_id, platform, status, scheduled_at, created_at) VALUES (1, 'tiktok', ?, ?, 1)").run(status, at).lastInsertRowid);
const statusOf = (db: Db, id: number): string => (db.prepare('SELECT status FROM publications WHERE id = ?').get(id) as { status: string }).status;

test('een publicatie die te lang geleden gepland was (pc stond uit) wordt "gemist" en niet alsnog gepost', () => {
  const { db, env, cleanup } = setup();
  const t = 10 * 24 * 3600_000;
  const old = pub(db, 'scheduled', t - MISSED_AFTER_MS - 60_000);
  const fresh = pub(db, 'scheduled', t - 60_000);
  const future = pub(db, 'scheduled', t + 3600_000);
  schedulerTick(env, t);
  assert.equal(statusOf(db, old), 'missed');
  assert.match((db.prepare('SELECT error FROM publications WHERE id = ?').get(old) as { error: string }).error, /Gemist/);
  assert.equal(statusOf(db, fresh), 'scheduled', 'binnen de marge: gewoon nog laten lopen');
  assert.equal(statusOf(db, future), 'scheduled');
  assert.equal((db.prepare("SELECT COUNT(*) AS n FROM jobs WHERE type = 'publish'").get() as { n: number }).n, 0, 'TikTok is niet gekoppeld, dus er wordt niets in de wachtrij gezet');
  cleanup();
});

test('een gemiste video kan opnieuw ingepland worden (blokkeert niets)', () => {
  const { db, env, cleanup } = setup();
  const t = 10 * 24 * 3600_000;
  pub(db, 'scheduled', t - MISSED_AFTER_MS - 1);
  schedulerTick(env, t);
  const blocking = db.prepare("SELECT COUNT(*) AS n FROM publications WHERE video_id = 1 AND status IN ('scheduled','publishing','published','in_inbox')").get() as { n: number };
  assert.equal(blocking.n, 0);
  cleanup();
});

test('een publicatie die bleef hangen in "publishing" zonder lopende taak wordt "mislukt", nooit automatisch opnieuw gepost', () => {
  const { db, env, cleanup } = setup();
  const t = 10 * 24 * 3600_000;
  const stuck = pub(db, 'publishing', t - 2 * 3600_000);
  const busy = pub(db, 'publishing', t - 2 * 3600_000);
  db.prepare("INSERT INTO jobs (type, payload, status, run_at, created_at) VALUES ('publish', ?, 'running', 1, 1)").run(JSON.stringify({ publicationId: busy }));
  schedulerTick(env, t);
  assert.equal(statusOf(db, stuck), 'failed');
  assert.match((db.prepare('SELECT error FROM publications WHERE id = ?').get(stuck) as { error: string }).error, /TikTok/);
  assert.equal(statusOf(db, busy), 'publishing', 'met een lopende taak laten we het met rust');
  cleanup();
});
