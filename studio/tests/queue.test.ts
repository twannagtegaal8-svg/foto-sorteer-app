import { test } from 'node:test';
import assert from 'node:assert/strict';
import { tempDb } from './helpers.ts';
import { enqueue, claim, complete, fail, heartbeat } from '../src/queue.ts';

test('een job wordt precies één keer opgepakt', () => {
  const { db, cleanup } = tempDb();
  enqueue(db, 'x', { a: 1 });
  const j = claim(db, 'w1');
  assert.equal(j?.type, 'x');
  assert.deepEqual(j?.payload, { a: 1 });
  assert.equal(claim(db, 'w2'), null);
  cleanup();
});

test('jobs met een toekomstige starttijd wachten', () => {
  const { db, cleanup } = tempDb();
  enqueue(db, 'later', {}, { runAt: 10_000 });
  assert.equal(claim(db, 'w', 1000, 5000), null);
  assert.equal(claim(db, 'w', 1000, 10_001)?.type, 'later');
  cleanup();
});

test('een uniqueKey voorkomt dubbele jobs', () => {
  const { db, cleanup } = tempDb();
  assert.ok(enqueue(db, 'x', {}, { uniqueKey: 'k' }));
  assert.equal(enqueue(db, 'x', {}, { uniqueKey: 'k' }), null);
  cleanup();
});

test('een mislukte job komt terug met uitstel en stopt na het maximum', () => {
  const { db, cleanup } = tempDb();
  enqueue(db, 'x', {}, { maxAttempts: 2, runAt: 0 });
  const a = claim(db, 'w', 1000, 0)!;
  fail(db, a.id, 'stuk', 500, 0);
  assert.equal(claim(db, 'w', 1000, 100), null, 'nog in uitstel');
  const b = claim(db, 'w', 1000, 600)!;
  assert.equal(b.attempts, 2);
  fail(db, b.id, 'weer stuk', 500, 600);
  assert.equal(claim(db, 'w', 1000, 100_000), null);
  const row = db.prepare('SELECT status, last_error FROM jobs').get() as { status: string; last_error: string };
  assert.equal(row.status, 'failed');
  assert.equal(row.last_error, 'weer stuk');
  cleanup();
});

test('een job van een gecrashte worker wordt na het verlopen van de lock opnieuw opgepakt', () => {
  const { db, cleanup } = tempDb();
  enqueue(db, 'x', {}, { runAt: 0 });
  claim(db, 'dode-worker', 1000, 0);
  assert.equal(claim(db, 'w2', 1000, 500), null, 'lock nog geldig');
  const again = claim(db, 'w2', 1000, 2000);
  assert.equal(again?.attempts, 2);
  cleanup();
});

test('heartbeat verlengt de lock en complete sluit af', () => {
  const { db, cleanup } = tempDb();
  enqueue(db, 'x', {}, { runAt: 0 });
  const j = claim(db, 'w', 1000, 0)!;
  heartbeat(db, j.id, 'w', 1000, 900);
  assert.equal(claim(db, 'w2', 1000, 1500), null);
  complete(db, j.id);
  assert.equal(claim(db, 'w2', 1000, 999_999), null);
  cleanup();
});
