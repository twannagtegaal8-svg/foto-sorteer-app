import { test } from 'node:test';
import assert from 'node:assert/strict';
import { tempDb } from './helpers.ts';
import type { Db } from '../src/db.ts';

function seedVideo(db: Db, status = 'pending_approval'): number {
  db.prepare("INSERT INTO productions (id, topic, status, stage, created_at, updated_at) VALUES (1, 't', 'running', 'x', 1, 1)").run();
  return Number(db.prepare("INSERT INTO videos (production_id, file, sha256, status, created_at) VALUES (1, 'a.mp4', 'abc', ?, 1)").run(status).lastInsertRowid);
}

test('een video kan niet "approved" worden zonder goedkeuringsregel', () => {
  const { db, cleanup } = tempDb();
  const id = seedVideo(db);
  assert.throws(() => db.prepare("UPDATE videos SET status = 'approved' WHERE id = ?").run(id), /geen goedkeuring/);
  cleanup();
});

test('een publicatie kan niet bestaan voor een niet-goedgekeurde video', () => {
  const { db, cleanup } = tempDb();
  const id = seedVideo(db);
  assert.throws(() => db.prepare("INSERT INTO publications (video_id, platform, status, scheduled_at, created_at) VALUES (?, 'tiktok', 'scheduled', 1, 1)").run(id), /niet goedgekeurd/);
  cleanup();
});

test('na goedkeuring van exact dit bestand mag het wel', () => {
  const { db, cleanup } = tempDb();
  const id = seedVideo(db);
  db.prepare("INSERT INTO approvals (video_id, decision, sha256, ts) VALUES (?, 'approve', 'abc', 1)").run(id);
  db.prepare("UPDATE videos SET status = 'approved' WHERE id = ?").run(id);
  db.prepare("INSERT INTO publications (video_id, platform, status, scheduled_at, created_at) VALUES (?, 'tiktok', 'scheduled', 1, 1)").run(id);
  cleanup();
});

test('goedkeuring van een ander bestand (andere hash) telt niet', () => {
  const { db, cleanup } = tempDb();
  const id = seedVideo(db);
  db.prepare("INSERT INTO approvals (video_id, decision, sha256, ts) VALUES (?, 'approve', 'andere', 1)").run(id);
  assert.throws(() => db.prepare("UPDATE videos SET status = 'approved' WHERE id = ?").run(id), /geen goedkeuring/);
  cleanup();
});

test('een afwijzing is geen goedkeuring', () => {
  const { db, cleanup } = tempDb();
  const id = seedVideo(db);
  db.prepare("INSERT INTO approvals (video_id, decision, sha256, ts) VALUES (?, 'reject', 'abc', 1)").run(id);
  assert.throws(() => db.prepare("UPDATE videos SET status = 'approved' WHERE id = ?").run(id), /geen goedkeuring/);
  cleanup();
});

test('goedkeuringen zijn onveranderlijk en niet te wissen', () => {
  const { db, cleanup } = tempDb();
  const id = seedVideo(db);
  db.prepare("INSERT INTO approvals (video_id, decision, sha256, ts) VALUES (?, 'approve', 'abc', 1)").run(id);
  assert.throws(() => db.prepare("UPDATE approvals SET decision = 'reject'").run(), /onveranderlijk/);
  assert.throws(() => db.prepare('DELETE FROM approvals').run(), /onveranderlijk/);
  cleanup();
});

test('een publicatie kan niet op "published" gezet worden nadat de video van bestand wisselt', () => {
  const { db, cleanup } = tempDb();
  const id = seedVideo(db);
  db.prepare("INSERT INTO approvals (video_id, decision, sha256, ts) VALUES (?, 'approve', 'abc', 1)").run(id);
  db.prepare("UPDATE videos SET status = 'approved' WHERE id = ?").run(id);
  const pid = Number(db.prepare("INSERT INTO publications (video_id, platform, status, scheduled_at, created_at) VALUES (?, 'tiktok', 'scheduled', 1, 1)").run(id).lastInsertRowid);
  db.prepare("UPDATE videos SET sha256 = 'gewijzigd' WHERE id = ?").run(id);
  assert.throws(() => db.prepare("UPDATE publications SET status = 'published' WHERE id = ?").run(pid), /niet goedgekeurd/);
  cleanup();
});

test('alle twaalf agents staan klaar', () => {
  const { db, cleanup } = tempDb();
  assert.equal((db.prepare('SELECT COUNT(*) AS n FROM agents').get() as { n: number }).n, 12);
  cleanup();
});
