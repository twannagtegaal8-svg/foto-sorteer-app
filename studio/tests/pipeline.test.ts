import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { existsSync, mkdtempSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { loadConfig } from '../src/config.ts';
import { openDb, type Db } from '../src/db.ts';
import { claim, complete, fail } from '../src/queue.ts';
import { runJob } from '../src/jobs.ts';
import { startProduction } from '../src/orchestrator.ts';
import { decide } from '../src/approvals.ts';
import { publishJob } from '../src/publisher.ts';
import { TikTok } from '../src/tiktok.ts';
import { saveCredentials } from '../src/secrets.ts';
import { localProvider } from '../src/providers/local.ts';
import type { Env } from '../src/agents.ts';
import type { Provider } from '../src/types.ts';

let dir: string, db: Db, env: Env;

before(() => {
  dir = mkdtempSync(join(tmpdir(), 'studio-pipe-'));
  const cfg = loadConfig({}, { dataDir: dir });
  db = openDb(join(dir, 'studio.db'));
  env = { cfg, db, provider: localProvider };
});
after(() => { db.close(); rmSync(dir, { recursive: true, force: true }); });

/** Runs queued jobs one by one, like the worker does, until nothing is left. */
async function drain(e: Env = env): Promise<void> {
  for (let guard = 0; guard < 200; guard++) {
    const job = claim(e.db, 'test', 60_000);
    if (!job) return;
    try { await runJob(e, job); complete(e.db, job.id); } catch (err) { fail(e.db, job.id, String(err), 0); }
  }
  throw new Error('te veel jobs');
}

const one = <T>(sql: string, ...p: (string | number)[]): T => db.prepare(sql).get(...p) as T;

test('een productie loopt door alle agents en eindigt bij jouw goedkeuring, niet bij publicatie', { timeout: 120_000 }, async () => {
  const id = startProduction(db, { source: 'manual' });
  await drain();
  const prod = one<{ status: string; stage: string }>('SELECT status, stage FROM productions WHERE id = ?', id);
  assert.equal(prod.status, 'awaiting_approval');
  const tasks = db.prepare("SELECT agent_key FROM tasks WHERE production_id = ? AND status = 'done' ORDER BY id").all(id) as { agent_key: string }[];
  assert.deepEqual(tasks.map(t => t.agent_key), ['trend_researcher', 'marketing_strategist', 'content_planner', 'scriptwriter', 'creative_director', 'video_producer', 'audio_specialist', 'video_editor', 'caption_writer', 'quality_controller', 'publishing_manager']);
  const v = one<{ id: number; status: string; file: string; qc_passed: number; width: number; height: number; duration: number }>('SELECT * FROM videos WHERE production_id = ?', id);
  assert.equal(v.status, 'pending_approval');
  assert.equal(v.qc_passed, 1);
  assert.equal(v.width, 1080); assert.equal(v.height, 1920);
  assert.ok(v.duration >= 8 && v.duration <= 30);
  assert.ok(statSync(join(dir, 'videos', v.file)).size > 50_000, 'videobestand bestaat');
  assert.equal(one<{ n: number }>('SELECT COUNT(*) AS n FROM publications').n, 0, 'er is niets gepland of gepubliceerd');
  assert.throws(() => db.prepare("INSERT INTO publications (video_id, platform, status, scheduled_at, created_at) VALUES (?, 'tiktok', 'scheduled', 1, 1)").run(v.id), /niet goedgekeurd/);
  assert.ok(one<{ n: number }>('SELECT COUNT(*) AS n FROM events').n > 20, 'de activiteit is gelogd');
  assert.equal(one<{ n: number }>("SELECT COUNT(*) AS n FROM agents WHERE status = 'working'").n, 0);
});

test('aanpassing vragen maakt een nieuwe versie; de oude wordt vervangen', { timeout: 120_000 }, async () => {
  const first = one<{ id: number; production_id: number; duration: number }>("SELECT id, production_id, duration FROM videos WHERE status = 'pending_approval' ORDER BY id LIMIT 1");
  await decide(db, dir, first.id, 'changes', 'Maak het korter en rustiger');
  assert.equal(one<{ status: string }>('SELECT status FROM videos WHERE id = ?', first.id).status, 'changes_requested');
  await drain();
  const vids = db.prepare('SELECT id, status, revision, duration FROM videos WHERE production_id = ? ORDER BY id').all(first.production_id) as { id: number; status: string; revision: number; duration: number }[];
  assert.equal(vids.length, 2);
  assert.equal(vids[1].status, 'pending_approval');
  assert.equal(vids[1].revision, 1);
  assert.ok(vids[1].duration < first.duration, `nieuwe versie (${vids[1].duration}s) is korter dan ${first.duration}s`);
  assert.equal(one<{ status: string }>('SELECT status FROM productions WHERE id = ?', first.production_id).status, 'awaiting_approval');
});

test('goedkeuren plant een publicatie; zonder TikTok-koppeling gebeurt er verder niets', async () => {
  const v = one<{ id: number }>("SELECT id FROM videos WHERE status = 'pending_approval' LIMIT 1");
  const res = await decide(db, dir, v.id, 'approve', 'Mooi');
  assert.ok(res.publicationId && res.scheduledAt! > Date.now());
  assert.equal(one<{ status: string }>('SELECT status FROM videos WHERE id = ?', v.id).status, 'approved');
  await publishJob(env, res.publicationId!);
  const pub = one<{ status: string; error: string }>('SELECT status, error FROM publications WHERE id = ?', res.publicationId!);
  assert.equal(pub.status, 'scheduled');
  assert.match(pub.error, /TikTok-koppeling/);
  await assert.rejects(() => decide(db, dir, v.id, 'approve', ''), /al beslist/);
});

test('een gewijzigd bestand kan niet goedgekeurd worden', { timeout: 120_000 }, async () => {
  const id = startProduction(db, { source: 'manual' });
  await drain();
  const v = one<{ id: number; file: string }>("SELECT id, file FROM videos WHERE production_id = ?", id);
  const { appendFileSync } = await import('node:fs');
  appendFileSync(join(dir, 'videos', v.file), 'x');
  await assert.rejects(() => decide(db, dir, v.id, 'approve', ''), /gewijzigd/);
  assert.equal(one<{ status: string }>('SELECT status FROM videos WHERE id = ?', v.id).status, 'pending_approval');
});

test('afwijzen sluit de productie af zonder publicatie', async () => {
  const v = one<{ id: number; production_id: number }>("SELECT id, production_id FROM videos WHERE status = 'pending_approval' LIMIT 1");
  await decide(db, dir, v.id, 'reject', 'Past niet');
  assert.equal(one<{ status: string }>('SELECT status FROM productions WHERE id = ?', v.production_id).status, 'rejected');
  assert.equal(one<{ n: number }>('SELECT COUNT(*) AS n FROM publications WHERE video_id = ?', v.id).n, 0);
});

test('kwaliteitscontrole stuurt een script met verboden woorden terug naar de scriptwriter', { timeout: 180_000 }, async () => {
  let calls = 0;
  const bad: Provider = {
    ...localProvider,
    async script(i, seed) {
      const s = await localProvider.script(i, seed);
      if (calls++ === 0) s.lines[1].text = 'Dit is helemaal gratis en gegarandeerd het beste.';
      return s;
    },
  };
  const e: Env = { ...env, provider: bad };
  const id = startProduction(db, { source: 'manual' });
  await drain(e);
  const p = one<{ revision: number; status: string }>('SELECT revision, status FROM productions WHERE id = ?', id);
  assert.equal(p.revision, 1, 'één automatische herkansing');
  assert.equal(p.status, 'awaiting_approval');
  assert.equal(one<{ qc_passed: number }>('SELECT qc_passed FROM videos WHERE production_id = ?', id).qc_passed, 1);
  const warn = db.prepare("SELECT message FROM events WHERE production_id = ? AND level = 'warn'").all(id) as { message: string }[];
  assert.ok(warn.some(w => /stuurt productie/.test(w.message)));
});

test('na goedkeuring en een gekoppeld TikTok-account gaat de video als concept naar de inbox (nepserver)', { timeout: 120_000 }, async () => {
  const calls: string[] = [];
  let uploaded = 0, range = '';
  const fake: Server = createServer((req, res) => {
    calls.push(`${req.method} ${req.url}`);
    const chunks: Buffer[] = [];
    req.on('data', c => chunks.push(c as Buffer));
    req.on('end', () => {
      const addr = fake.address() as AddressInfo;
      const json = (o: unknown): void => { res.writeHead(200, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(o)); };
      if (req.url === '/v2/post/publish/inbox/video/init/') {
        assert.equal(req.headers.authorization, 'Bearer test-token');
        json({ data: { publish_id: 'v_inbox~1', upload_url: `http://127.0.0.1:${addr.port}/upload` }, error: { code: 'ok' } });
      } else if (req.url === '/upload') { uploaded = Buffer.concat(chunks).length; range = String(req.headers['content-range']); res.writeHead(200); res.end(); }
      else if (req.url === '/v2/post/publish/status/fetch/') json({ data: { status: 'SEND_TO_USER_INBOX' }, error: { code: 'ok' } });
      else { res.writeHead(404); res.end(); }
    });
  });
  await new Promise<void>(r => fake.listen(0, '127.0.0.1', r));
  process.env.TIKTOK_CLIENT_KEY = 'k'; process.env.TIKTOK_CLIENT_SECRET = 's';
  try {
    const id = startProduction(db, { source: 'manual' });
    await drain();
    const v = one<{ id: number; file: string }>('SELECT id, file FROM videos WHERE production_id = ?', id);
    const { publicationId } = await decide(db, dir, v.id, 'approve', '');
    saveCredentials(db, env.cfg.secret, 'tiktok', { accessToken: 'test-token', refreshToken: 'r', expiresAt: Date.now() + 3600_000 });
    const tt = new TikTok(env.cfg, db, { base: `http://127.0.0.1:${(fake.address() as AddressInfo).port}` });
    await publishJob(env, publicationId!, tt, 1);
    const pub = one<{ status: string; external_id: string }>('SELECT status, external_id FROM publications WHERE id = ?', publicationId!);
    assert.equal(pub.status, 'in_inbox');
    assert.equal(pub.external_id, 'v_inbox~1');
    const size = statSync(join(dir, 'videos', v.file)).size;
    assert.equal(uploaded, size);
    assert.equal(range, `bytes 0-${size - 1}/${size}`);
    assert.ok(calls.includes('POST /v2/post/publish/inbox/video/init/'));
    assert.ok(!calls.some(c => c.includes('/video/init/') && !c.includes('inbox')), 'geen direct-post in inbox-modus');
  } finally { fake.close(); delete process.env.TIKTOK_CLIENT_KEY; delete process.env.TIKTOK_CLIENT_SECRET; }
});

test('een niet-goedgekeurde video kan niet naar TikTok, ook niet als iemand de database om een publicatie vraagt', { timeout: 120_000 }, async () => {
  const id = startProduction(db, { source: 'manual' });
  await drain();
  const v = one<{ id: number }>('SELECT id FROM videos WHERE production_id = ?', id);
  const { assertPublishable } = await import('../src/publisher.ts');
  await assert.rejects(() => assertPublishable(db, dir, v.id), /niet goedgekeurd/);
  assert.ok(existsSync(dir));
});
