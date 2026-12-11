import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { IncomingMessage } from 'node:http';
import { loadConfig } from '../src/config.ts';
import { clientIp } from '../src/http.ts';
import { tempDb } from './helpers.ts';
import { createAdmin, enableTotp, login, newTotpSecret, totpCode, totpEnabled } from '../src/auth.ts';
import { schedulerTick, MISSED_AFTER_MS } from '../src/scheduler.ts';
import { findFont } from '../src/media.ts';
import type { Db } from '../src/db.ts';
import type { Env } from '../src/agents.ts';
import type { TikTok } from '../src/tiktok.ts';

const req = (headers: Record<string, string>, remote = '127.0.0.1'): IncomingMessage => ({ headers, socket: { remoteAddress: remote } }) as unknown as IncomingMessage;
const base = { dataDir: tempDb().dir, port: 0 };
const withProxy = (proxy: 'none' | 'caddy' | 'cloudflare') => loadConfig({}, { ...base, publicUrl: 'https://studio.mapjesmaker.nl/admin', proxy });

// ---- IP-begrenzing achter Caddy ------------------------------------------------------------------------------------

test('proxy "caddy": het adres komt uit de X-Forwarded-For die Caddy zet, niet uit door de bezoeker verzonnen CF-Connecting-IP', () => {
  const cfg = withProxy('caddy');
  assert.equal(clientIp(req({ 'x-forwarded-for': '198.51.100.4' }), cfg), '198.51.100.4');
  // een bezoeker die zelf headers meestuurt: Caddy vervangt X-Forwarded-For, CF-Connecting-IP blijft genegeerd
  assert.equal(clientIp(req({ 'x-forwarded-for': '198.51.100.4', 'cf-connecting-ip': '1.2.3.4' }), cfg), '198.51.100.4');
  assert.equal(clientIp(req({ 'cf-connecting-ip': '1.2.3.4' }), cfg), '127.0.0.1', 'zonder X-Forwarded-For valt het terug op de verbinding zelf');
});

test('proxy "caddy": een ongeldige X-Forwarded-For wordt niet geloofd', () => {
  assert.equal(clientIp(req({ 'x-forwarded-for': 'geen-ip' }), withProxy('caddy')), '127.0.0.1');
});

test('proxy "cloudflare": CF-Connecting-IP gaat voor, daarna X-Forwarded-For', () => {
  const cfg = withProxy('cloudflare');
  assert.equal(clientIp(req({ 'cf-connecting-ip': '203.0.113.9', 'x-forwarded-for': '1.1.1.1, 198.51.100.4' }), cfg), '203.0.113.9');
  assert.equal(clientIp(req({ 'cf-connecting-ip': 'x', 'x-forwarded-for': '1.1.1.1, 198.51.100.4' }), cfg), '198.51.100.4');
});

test('proxy "none" (standaard): headers worden nooit geloofd', () => {
  const cfg = withProxy('none');
  assert.equal(clientIp(req({ 'x-forwarded-for': '1.1.1.1', 'cf-connecting-ip': '2.2.2.2' }), cfg), '127.0.0.1');
});

test('proxy-headers worden alleen geloofd als de verbinding van de eigen machine komt (loopback)', () => {
  for (const proxy of ['caddy', 'cloudflare'] as const) {
    const cfg = withProxy(proxy);
    assert.equal(clientIp(req({ 'x-forwarded-for': '1.1.1.1', 'cf-connecting-ip': '2.2.2.2' }, '203.0.113.50'), cfg), '203.0.113.50', `${proxy}: rechtstreekse verbinding van buiten`);
    assert.equal(clientIp(req({ 'x-forwarded-for': '1.1.1.1' }, '::ffff:127.0.0.1'), cfg), '1.1.1.1', `${proxy}: IPv4-in-IPv6 loopback telt als lokaal`);
    assert.equal(clientIp(req({ 'x-forwarded-for': '1.1.1.1' }, '::1'), cfg), '1.1.1.1', `${proxy}: ::1 telt als lokaal`);
  }
});

test('STUDIO_PROXY uit de omgeving; het oude STUDIO_TRUST_PROXY=1 betekent Cloudflare; onbekende waarde faalt hard', () => {
  assert.equal(loadConfig({}, { ...base }).proxy, 'none');
  assert.equal(loadConfig({ STUDIO_PROXY: 'caddy' }, { ...base }).proxy, 'caddy');
  assert.equal(loadConfig({ STUDIO_PROXY: 'Cloudflare' }, { ...base }).proxy, 'cloudflare');
  assert.equal(loadConfig({ STUDIO_TRUST_PROXY: '1' }, { ...base }).proxy, 'cloudflare');
  assert.equal(loadConfig({ STUDIO_TRUST_PROXY: '1', STUDIO_PROXY: 'caddy' }, { ...base }).proxy, 'caddy', 'de nieuwe instelling wint');
  assert.throws(() => loadConfig({ STUDIO_PROXY: 'nginx' }, { ...base }), /STUDIO_PROXY/);
});

test('achter Caddy begrenst de inlogbeperking per bezoeker: één bezoeker kan de eigenaar niet buitensluiten via een gedeeld adres', () => {
  const { db, cleanup } = tempDb();
  createAdmin(db, 'twan', 'een-lang-wachtwoord-123');
  const cfg = withProxy('caddy');
  const attacker = clientIp(req({ 'x-forwarded-for': '198.51.100.4' }), cfg);
  const owner = clientIp(req({ 'x-forwarded-for': '203.0.113.7' }), cfg);
  for (let i = 0; i < 5; i++) assert.equal(login(db, attacker, 'ua', 'twan', 'fout-fout-fout-1', 1000 + i), null);
  assert.equal(login(db, attacker, 'ua', 'twan', 'een-lang-wachtwoord-123', 1010), null, 'aanvaller geblokkeerd, ook met het goede wachtwoord');
  assert.ok(login(db, owner, 'ua', 'twan', 'een-lang-wachtwoord-123', 1020), 'de eigenaar kan gewoon inloggen');
  cleanup();
});

// ---- TOTP-code pas verbruiken na een goed wachtwoord -----------------------------------------------------------------

test('een geldige TOTP-code wordt niet verbruikt als het wachtwoord fout is', () => {
  const { db, cleanup } = tempDb();
  const key = Buffer.alloc(32, 7);
  createAdmin(db, 'twan', 'een-lang-wachtwoord-123');
  const t = Date.UTC(2026, 11, 11, 20, 0, 0);
  const secret = newTotpSecret();
  enableTotp(db, key, secret, totpCode(secret, t), t);
  assert.ok(totpEnabled(db));
  const code = totpCode(secret, t + 30_000); // een nieuwe stap, nog niet gebruikt
  assert.equal(login(db, '1.2.3.4', 'ua', 'twan', 'fout-fout-fout-1', t + 31_000, { key, code }), null);
  assert.ok(login(db, '1.2.3.4', 'ua', 'twan', 'een-lang-wachtwoord-123', t + 32_000, { key, code }), 'dezelfde code werkt nog met het goede wachtwoord');
  assert.equal(login(db, '1.2.3.4', 'ua', 'twan', 'een-lang-wachtwoord-123', t + 33_000, { key, code }), null, 'na een geslaagde login is de code wel verbruikt');
  cleanup();
});

test('een foute gebruikersnaam verbruikt de TOTP-code evenmin', () => {
  const { db, cleanup } = tempDb();
  const key = Buffer.alloc(32, 7);
  createAdmin(db, 'twan', 'een-lang-wachtwoord-123');
  const t = Date.UTC(2026, 11, 11, 20, 0, 0);
  const secret = newTotpSecret();
  enableTotp(db, key, secret, totpCode(secret, t), t);
  const code = totpCode(secret, t + 30_000);
  assert.equal(login(db, '1.2.3.4', 'ua', 'iemand', 'een-lang-wachtwoord-123', t + 31_000, { key, code }), null);
  assert.ok(login(db, '1.2.3.4', 'ua', 'twan', 'een-lang-wachtwoord-123', t + 32_000, { key, code }));
  cleanup();
});

// ---- "Gemist": de uitleg klopt met de echte oorzaak -----------------------------------------------------------------

function setup(): { db: Db; env: Env; cleanup: () => void } {
  const { db, dir, cleanup } = tempDb();
  db.prepare("INSERT INTO productions (id, topic, status, stage, created_at, updated_at) VALUES (1, 't', 'running', 'x', 1, 1)").run();
  db.prepare("INSERT INTO videos (id, production_id, file, sha256, status, created_at) VALUES (1, 1, 'a.mp4', 'abc', 'pending_approval', 1)").run();
  db.prepare("INSERT INTO approvals (video_id, decision, sha256, ts) VALUES (1, 'approve', 'abc', 1)").run();
  db.prepare("UPDATE videos SET status = 'approved' WHERE id = 1").run();
  return { db, env: { cfg: loadConfig({}, { dataDir: dir }), db, provider: undefined as never }, cleanup };
}
const pub = (db: Db, at: number): number =>
  Number(db.prepare("INSERT INTO publications (video_id, platform, status, scheduled_at, created_at) VALUES (1, 'tiktok', 'scheduled', ?, 1)").run(at).lastInsertRowid);
const errorOf = (db: Db, id: number): string => (db.prepare('SELECT error FROM publications WHERE id = ?').get(id) as { error: string }).error;
const DAY = 24 * 3600_000;

test('gemist omdat TikTok niet gekoppeld is: de uitleg noemt de koppeling, niet "de studio draaide niet"', () => {
  const { db, env, cleanup } = setup();
  const t = 10 * DAY;
  schedulerTick(env, t - 60_000); // de studio draait en tikt gewoon door
  const id = pub(db, t - MISSED_AFTER_MS - 60_000);
  schedulerTick(env, t);
  const err = errorOf(db, id);
  assert.match(err, /TikTok/);
  assert.match(err, /niet gekoppeld/);
  assert.doesNotMatch(err, /studio draaide niet/);
  cleanup();
});

test('gemist omdat de studio lang stil lag (server uit): de uitleg zegt dat de studio niet draaide', () => {
  const { db, env, cleanup } = setup();
  const connected = { ready: () => true } as unknown as TikTok;
  const t = 10 * DAY;
  schedulerTick(env, t - 5 * 3600_000, connected); // laatste teken van leven, 5 uur geleden
  const id = pub(db, t - MISSED_AFTER_MS - 60_000);
  schedulerTick(env, t, connected);
  assert.match(errorOf(db, id), /studio draaide niet/);
  cleanup();
});

test('gemist terwijl de studio wel draaide en TikTok gekoppeld is: neutrale uitleg, geen valse beschuldiging', () => {
  const { db, env, cleanup } = setup();
  const connected = { ready: () => true } as unknown as TikTok;
  const t = 10 * DAY;
  schedulerTick(env, t - 60_000, connected);
  const id = pub(db, t - MISSED_AFTER_MS - 60_000);
  schedulerTick(env, t, connected);
  const err = errorOf(db, id);
  assert.match(err, /Gemist/);
  assert.doesNotMatch(err, /studio draaide niet/);
  assert.doesNotMatch(err, /niet gekoppeld/);
  cleanup();
});

test('de stilteperiode wordt vastgelegd: de tick onthoudt wanneer hij voor het laatst liep', () => {
  const { db, env, cleanup } = setup();
  schedulerTick(env, 12345);
  assert.equal((db.prepare("SELECT value FROM meta WHERE key = 'scheduler_last_tick'").get() as { value: string }).value, '12345');
  cleanup();
});

// ---- Zelfstandig werkend lettertype ----------------------------------------------------------------------------------

test('de studio levert zijn eigen lettertype en ontwerpbestanden mee (geen afhankelijkheid van de foto-app)', () => {
  const cfg = loadConfig({}, { ...base });
  assert.ok(existsSync(join(cfg.designDir, 'tokens.css')), 'tokens.css');
  assert.ok(existsSync(join(cfg.designDir, 'font.woff2')), 'font.woff2');
  assert.ok(!cfg.designDir.includes(`${'foto-sorteer-app'}${'/src'}`));
  assert.match(readFileSync(join(cfg.designDir, 'tokens.css'), 'utf8'), /--/);
});

test('findFont: zonder FONT_PATH en zonder systeemlettertypen wordt het meegeleverde lettertype gebruikt', () => {
  const saved = process.env.FONT_PATH;
  delete process.env.FONT_PATH;
  try {
    const f = findFont();
    assert.ok(existsSync(f));
    assert.match(f, /studio[\\/]assets[\\/]fonts[\\/]/, `verwacht het meegeleverde lettertype, kreeg ${f}`);
  } finally { if (saved !== undefined) process.env.FONT_PATH = saved; }
});
