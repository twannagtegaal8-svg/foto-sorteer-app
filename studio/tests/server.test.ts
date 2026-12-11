import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import type { AddressInfo } from 'node:net';
import type { Server } from 'node:http';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { loadConfig } from '../src/config.ts';
import { openDb, type Db } from '../src/db.ts';
import { createAdmin } from '../src/auth.ts';
import { createApp } from '../src/app.ts';

const PW = 'een-lang-wachtwoord-123';
let server: Server, base: string, dir: string, db: Db;

before(async () => {
  dir = mkdtempSync(join(tmpdir(), 'studio-srv-'));
  const cfg = loadConfig({}, { dataDir: dir, port: 0, cookieSecure: false });
  db = openDb(join(dir, 'studio.db'));
  createAdmin(db, 'twan', PW);
  server = createApp(cfg, db);
  await new Promise<void>(r => server.listen(0, '127.0.0.1', r));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
after(() => { server.close(); server.closeAllConnections(); db.close(); rmSync(dir, { recursive: true, force: true }); });

async function login(pw = PW, extra: Record<string, string> = {}) {
  return fetch(`${base}/admin/api/login`, { method: 'POST', headers: { 'Content-Type': 'application/json', ...extra }, body: JSON.stringify({ username: 'twan', password: pw }) });
}
function cookieOf(r: Response): string { return (r.headers.get('set-cookie') ?? '').split(';')[0]; }

test('de hoofdsite-root en onbekende paden tonen niets', async () => {
  for (const p of ['/', '/geheim', '/admin/onbekend']) assert.equal((await fetch(base + p)).status, 404, p);
});

test('zonder sessie zie je alleen het inlogscherm, geen dashboard', async () => {
  const r = await fetch(`${base}/admin`);
  assert.equal(r.status, 200);
  const html = await r.text();
  assert.match(html, /Inloggen/);
  assert.doesNotMatch(html, /dashboard|agents|goedkeuring/i);
  assert.match(r.headers.get('x-robots-tag') ?? '', /noindex/);
  assert.equal(r.headers.get('x-frame-options'), 'DENY');
});

test('API en dashboardbestanden vragen om een sessie', async () => {
  for (const p of ['/admin/api/dashboard', '/admin/api/agents', '/admin/api/session', '/admin/api/stream', '/admin/api/videos/1/file']) {
    assert.equal((await fetch(base + p)).status, 401, p);
  }
  for (const p of ['/admin/ui/app.js', '/admin/ui/app.css', '/admin/design/tokens.css']) {
    assert.equal((await fetch(base + p)).status, 404, `${p} mag niet zichtbaar zijn`);
  }
});

test('er is geen registratie-route', async () => {
  for (const p of ['/admin/api/register', '/admin/api/signup', '/admin/register']) {
    const r = await fetch(base + p, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' });
    assert.ok(r.status === 404 || r.status === 401, `${p} gaf ${r.status}`);
  }
});

test('inloggen met goed wachtwoord zet een HttpOnly, SameSite=Strict cookie met pad /admin', async () => {
  const r = await login();
  assert.equal(r.status, 200);
  const sc = r.headers.get('set-cookie') ?? '';
  assert.match(sc, /HttpOnly/); assert.match(sc, /SameSite=Strict/); assert.match(sc, /Path=\/admin/);
  const s = await fetch(`${base}/admin/api/session`, { headers: { cookie: cookieOf(r) } });
  assert.equal(s.status, 200);
  assert.ok((await s.json() as { csrf: string }).csrf);
});

test('met sessie zie je het dashboard en de beheerbestanden', async () => {
  const c = cookieOf(await login());
  const page = await (await fetch(`${base}/admin`, { headers: { cookie: c } })).text();
  assert.match(page, /studio/i);
  assert.equal((await fetch(`${base}/admin/ui/app.js`, { headers: { cookie: c } })).status, 200);
  assert.equal((await fetch(`${base}/admin/api/dashboard`, { headers: { cookie: c } })).status, 200);
});

test('state-changing verzoeken zonder CSRF-token of met vreemde Origin worden geweigerd', async () => {
  const c = cookieOf(await login());
  const csrf = (await (await fetch(`${base}/admin/api/session`, { headers: { cookie: c } })).json() as { csrf: string }).csrf;
  const post = (headers: Record<string, string>) => fetch(`${base}/admin/api/logout`, { method: 'POST', headers: { cookie: c, 'Content-Type': 'application/json', ...headers }, body: '{}' });
  assert.equal((await post({})).status, 403, 'zonder token');
  assert.equal((await post({ 'x-csrf-token': 'fout' })).status, 403, 'verkeerd token');
  assert.equal((await post({ 'x-csrf-token': csrf, origin: 'https://kwaadaardig.example' })).status, 403, 'vreemde origin');
  assert.equal((await post({ 'x-csrf-token': csrf })).status, 200, 'goed token');
  assert.equal((await fetch(`${base}/admin/api/session`, { headers: { cookie: c } })).status, 401, 'na uitloggen is de sessie weg');
});

test('inloggen vanaf een vreemde Origin wordt geweigerd', async () => {
  assert.equal((await login(PW, { origin: 'https://kwaadaardig.example' })).status, 403);
});

test('fout wachtwoord geeft een algemene fout; na vijf pogingen volgt een blokkade (429)', async () => {
  const codes: number[] = [];
  for (let i = 0; i < 6; i++) codes.push((await login('fout-fout-fout-1')).status);
  assert.deepEqual(codes.slice(0, 5), [401, 401, 401, 401, 401]);
  assert.equal(codes[5], 429);
  assert.equal((await login(PW)).status, 429, 'ook het juiste wachtwoord mag dan niet');
});

test('een verzoek met een vreemde Host-header (DNS-rebinding) krijgt 404, ook op /admin', async () => {
  const { request } = await import('node:http');
  const status = (host: string) => new Promise<number>((res, rej) => { const q = request(base + '/admin', { headers: { Host: host } }, m => { m.resume(); res(m.statusCode ?? 0); }); q.on('error', rej); q.end(); });
  assert.equal(await status('evil.example'), 404);
  assert.equal(await status('mapjesmaker.nl'), 404);
  assert.equal(await status(new URL(base).host), 200);
});

test('inloggen met 2-staps via de server: zonder code 401, met goede code 200', async () => {
  const { totpCode, newTotpSecret, enableTotp, disableTotp } = await import('../src/auth.ts');
  db.prepare('DELETE FROM login_attempts').run(); // eerdere tests hebben de IP-limiet al aangeraakt
  const secret = newTotpSecret();
  enableTotp(db, loadConfig({}, { dataDir: dir }).secret, secret, totpCode(secret, Date.now()));
  try {
    const bad = await fetch(`${base}/admin/api/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ username: 'twan', password: PW }) });
    assert.equal(bad.status, 401);
    // dezelfde stap is net gebruikt bij het inschakelen; de volgende stap is toegestaan binnen het venster
    const good = await fetch(`${base}/admin/api/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ username: 'twan', password: PW, code: totpCode(secret, Date.now() + 30_000) }) });
    assert.equal(good.status, 200);
  } finally { disableTotp(db); }
});
