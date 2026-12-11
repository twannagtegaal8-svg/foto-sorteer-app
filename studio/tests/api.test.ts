import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import type { AddressInfo } from 'node:net';
import type { Server } from 'node:http';
import { mkdtempSync, rmSync, writeFileSync, mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createHash } from 'node:crypto';
import { loadConfig } from '../src/config.ts';
import { openDb, logEvent, type Db } from '../src/db.ts';
import { createAdmin } from '../src/auth.ts';
import { createApp } from '../src/app.ts';

const PW = 'een-lang-wachtwoord-123';
let server: Server, base: string, dir: string, db: Db, cookie = '', csrf = '';

const BYTES = Buffer.from('0123456789'.repeat(20));
function seedVideo(): number {
  db.prepare("INSERT OR IGNORE INTO productions (id, topic, status, stage, created_at, updated_at) VALUES (1, 't', 'awaiting_approval', 'x', 1, 1)").run();
  const sha = createHash('sha256').update(BYTES).digest('hex');
  const id = Number(db.prepare("INSERT INTO videos (production_id, file, thumb, sha256, title, caption, status, created_at, duration) VALUES (1, 'v.mp4', 'v.jpg', ?, 'Titel', 'Bijschrift', 'pending_approval', ?, 15)").run(sha, Date.now()).lastInsertRowid);
  return id;
}

before(async () => {
  dir = mkdtempSync(join(tmpdir(), 'studio-api-'));
  mkdirSync(join(dir, 'videos'), { recursive: true });
  writeFileSync(join(dir, 'videos', 'v.mp4'), BYTES);
  const cfg = loadConfig({}, { dataDir: dir, port: 0, cookieSecure: false });
  db = openDb(join(dir, 'studio.db'));
  createAdmin(db, 'twan', PW);
  server = createApp(cfg, db);
  await new Promise<void>(r => server.listen(0, '127.0.0.1', r));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  const r = await fetch(`${base}/admin/api/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ username: 'twan', password: PW }) });
  cookie = (r.headers.get('set-cookie') ?? '').split(';')[0];
  csrf = (await (await fetch(`${base}/admin/api/session`, { headers: { cookie } })).json() as { csrf: string }).csrf;
});
after(() => { server.close(); server.closeAllConnections(); db.close(); rmSync(dir, { recursive: true, force: true }); });

const get = (p: string, h: Record<string, string> = {}) => fetch(base + p, { headers: { cookie, ...h } });
const send = (method: string, p: string, body: unknown) => fetch(base + p, { method, headers: { cookie, 'x-csrf-token': csrf, 'Content-Type': 'application/json' }, body: JSON.stringify(body) });

test('dashboard geeft alle tellers uit het opdrachtbriefje', async () => {
  const d = await (await get('/admin/api/dashboard')).json() as Record<string, Record<string, unknown>>;
  assert.equal(d.agents.total, 12);
  for (const k of ['active', 'working']) assert.ok(k in d.agents);
  for (const k of ['inProgress', 'awaitingApproval']) assert.ok(k in d.productions);
  for (const k of ['finished', 'pendingApproval']) assert.ok(k in d.videos);
  assert.ok('scheduled' in d.publications);
  assert.equal(d.provider.paid, false);
});

test('agents tonen rol, status en taakgeschiedenis', async () => {
  const list = await (await get('/admin/api/agents')).json() as { key: string; name: string; role: string; status: string }[];
  assert.equal(list.length, 12);
  assert.ok(list.every(a => a.name && a.role && a.status));
  const one = await (await get('/admin/api/agents/scriptwriter')).json() as { tasks: unknown[] };
  assert.ok(Array.isArray(one.tasks));
  assert.equal((await get('/admin/api/agents/bestaatniet')).status, 404);
});

test('video wordt met Range-verzoeken geleverd (nodig om te kunnen scrubben)', async () => {
  const id = seedVideo();
  const full = await get(`/admin/api/videos/${id}/file`);
  assert.equal(full.status, 200);
  assert.equal(full.headers.get('content-type'), 'video/mp4');
  assert.equal((await full.arrayBuffer()).byteLength, BYTES.length);
  const part = await get(`/admin/api/videos/${id}/file`, { range: 'bytes=10-19' });
  assert.equal(part.status, 206);
  assert.equal(part.headers.get('content-range'), `bytes 10-19/${BYTES.length}`);
  assert.equal(Buffer.from(await part.arrayBuffer()).toString(), '0123456789');
});

test('realtime log: een nieuw event komt binnen via de stream', async () => {
  const ctrl = new AbortController();
  const res = await fetch(`${base}/admin/api/stream?after=0`, { headers: { cookie }, signal: ctrl.signal });
  assert.equal(res.headers.get('content-type'), 'text/event-stream');
  setTimeout(() => logEvent(db, 'Test-bericht uit de worker', { agent: 'scriptwriter' }), 300);
  const reader = res.body!.getReader();
  let text = '';
  const deadline = Date.now() + 5000;
  while (Date.now() < deadline && !text.includes('Test-bericht')) { const { value } = await reader.read(); text += Buffer.from(value ?? []).toString(); }
  ctrl.abort();
  assert.match(text, /event: log/);
  assert.match(text, /Test-bericht uit de worker/);
});

test('goedkeuren via de API plant een publicatie en kan maar één keer', async () => {
  const id = seedVideo();
  const r = await send('POST', `/admin/api/videos/${id}/decision`, { decision: 'approve' });
  assert.equal(r.status, 200);
  const body = await r.json() as { publicationId: number };
  assert.ok(body.publicationId);
  assert.equal((await send('POST', `/admin/api/videos/${id}/decision`, { decision: 'approve' })).status, 409);
  const pubs = await (await get('/admin/api/publications')).json() as { videoId: number; status: string }[];
  assert.ok(pubs.some(p => p.videoId === id && p.status === 'scheduled'));
});

test('aanpassingen vragen zonder uitleg wordt geweigerd', async () => {
  const id = seedVideo();
  assert.equal((await send('POST', `/admin/api/videos/${id}/decision`, { decision: 'changes', note: '  ' })).status, 400);
});

test('bulk: meerdere video\'s tegelijk goedkeuren of afwijzen, met resultaat per video', async () => {
  const a = seedVideo(), b = seedVideo();
  const r = await (await send('POST', '/admin/api/approvals/bulk', { ids: [a, b, 99999], decision: 'approve' })).json() as { results: { id: number; ok: boolean }[] };
  assert.deepEqual(r.results.map(x => x.ok), [true, true, false]);
  assert.equal((await send('POST', '/admin/api/approvals/bulk', { ids: [a], decision: 'changes' })).status, 400, 'bulk kan geen aanpassing vragen');
  assert.equal((await send('POST', '/admin/api/approvals/bulk', { ids: [], decision: 'approve' })).status, 400);
});

test('goedkeuringsoverzicht per dag toont de gemaakte video\'s', async () => {
  seedVideo();
  const list = await (await get('/admin/api/approvals?scope=pending')).json() as { id: number }[];
  assert.ok(list.length >= 1);
  const today = new Date(); const day = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;
  const byDay = await (await get(`/admin/api/approvals?scope=day&day=${day}`)).json() as unknown[];
  assert.ok(byDay.length >= 1);
});

test('instellingen worden gevalideerd; een betaalde provider kan niet zonder serverconfiguratie', async () => {
  assert.equal((await send('PUT', '/admin/api/settings', { provider: 'claude' })).status, 400);
  assert.equal((await send('PUT', '/admin/api/settings', { autopilot: { enabled: true, perDay: 99, maxPending: 5, intervalMin: 30 } })).status, 400);
  assert.equal((await send('PUT', '/admin/api/settings', { trendFeeds: ['http://onveilig.example/feed'] })).status, 400);
  assert.equal((await send('PUT', '/admin/api/settings', { autopilot: { enabled: true, perDay: 3, maxPending: 5, intervalMin: 30 } })).status, 200);
  const s = await (await get('/admin/api/settings')).json() as { autopilot: { enabled: boolean }; paidProvidersAllowed: boolean };
  assert.equal(s.autopilot.enabled, true);
  assert.equal(s.paidProvidersAllowed, false);
});

test('TikTok-callback met onbekende state koppelt niets', async () => {
  const r = await fetch(`${base}/admin/api/tiktok/callback?code=abc&state=verzonnen`);
  assert.equal(r.status, 400);
  const st = await (await get('/admin/api/tiktok/status')).json() as { connected: boolean };
  assert.equal(st.connected, false);
});

test('een productie starten via de API zet werk klaar voor de worker', async () => {
  const r = await send('POST', '/admin/api/productions', { topic: 'dubbele foto\'s' });
  assert.equal(r.status, 201);
  const { id } = await r.json() as { id: number };
  const job = db.prepare("SELECT type, payload FROM jobs WHERE type = 'agent_task' ORDER BY id DESC LIMIT 1").get() as { type: string; payload: string };
  assert.equal(JSON.parse(job.payload).productionId, id);
  assert.equal(JSON.parse(job.payload).agent, 'trend_researcher');
});
