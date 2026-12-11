import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { IncomingMessage } from 'node:http';
import { loadConfig } from '../src/config.ts';
import { clientIp, hostAllowed, originAllowed, sessionCookie } from '../src/http.ts';
import { tempDb } from './helpers.ts';
import { totpCode, verifyTotp, newTotpSecret, base32Decode, base32Encode, enableTotp, disableTotp, totpEnabled, createAdmin, login } from '../src/auth.ts';

const req = (headers: Record<string, string>, remote = '127.0.0.1'): IncomingMessage => ({ headers, socket: { remoteAddress: remote } }) as unknown as IncomingMessage;
const base = { dataDir: tempDb().dir, port: 0 };
const tunnelCfg = () => loadConfig({}, { ...base, publicUrl: 'https://studio.mapjesmaker.nl/admin', trustProxy: true });

test('met een https-publicUrl is de sessiecookie altijd Secure, ook als de server alleen lokaal luistert', () => {
  const cfg = loadConfig({}, { ...base, publicUrl: 'https://studio.mapjesmaker.nl/admin' });
  assert.equal(cfg.cookieSecure, true);
  assert.match(sessionCookie(cfg, 'abc', 60), /; Secure/);
  assert.match(sessionCookie(cfg, 'abc', 60), /HttpOnly; SameSite=Strict/);
  assert.doesNotMatch(sessionCookie(cfg, 'abc', 60), /Domain=/); // host-only: nooit gedeeld met mapjesmaker.nl
});

test('hostcontrole: alleen de eigen hostnaam en lokale namen (tegen DNS-rebinding)', () => {
  const cfg = tunnelCfg();
  assert.equal(hostAllowed(req({ host: 'studio.mapjesmaker.nl' }), cfg), true);
  assert.equal(hostAllowed(req({ host: 'STUDIO.mapjesmaker.nl:443' }), cfg), true);
  assert.equal(hostAllowed(req({ host: '127.0.0.1:8787' }), cfg), true);
  assert.equal(hostAllowed(req({ host: 'localhost:8787' }), cfg), true);
  assert.equal(hostAllowed(req({ host: 'mapjesmaker.nl' }), cfg), false);
  assert.equal(hostAllowed(req({ host: 'evil.example' }), cfg), false);
  assert.equal(hostAllowed(req({}), cfg), false);
});

test('STUDIO_ALLOWED_HOSTS vervangt de afgeleide lijst', () => {
  const cfg = loadConfig({ STUDIO_ALLOWED_HOSTS: 'a.example, b.example' }, { ...base });
  assert.equal(hostAllowed(req({ host: 'b.example' }), cfg), true);
  assert.equal(hostAllowed(req({ host: 'studio.mapjesmaker.nl' }), cfg), false);
});

test('clientIp: CF-Connecting-IP alleen vertrouwen achter de tunnel', () => {
  const cfg = tunnelCfg();
  assert.equal(clientIp(req({ 'cf-connecting-ip': '203.0.113.9', 'x-forwarded-for': '1.1.1.1, 198.51.100.4' }), cfg), '203.0.113.9');
  assert.equal(clientIp(req({ 'cf-connecting-ip': 'geen-ip', 'x-forwarded-for': '1.1.1.1, 198.51.100.4' }), cfg), '198.51.100.4');
  const noProxy = loadConfig({}, { ...base, trustProxy: false });
  assert.equal(clientIp(req({ 'cf-connecting-ip': '203.0.113.9' }, '10.0.0.5'), noProxy), '10.0.0.5');
});

test('origin: de publicUrl-origin wordt automatisch toegestaan, andere sites niet', () => {
  const cfg = tunnelCfg();
  assert.equal(originAllowed(req({ host: 'studio.mapjesmaker.nl', origin: 'https://studio.mapjesmaker.nl' }), cfg), true);
  assert.equal(originAllowed(req({ host: 'studio.mapjesmaker.nl', origin: 'https://mapjesmaker.nl' }), cfg), false);
  assert.equal(originAllowed(req({ host: 'studio.mapjesmaker.nl', origin: 'https://evil.example' }), cfg), false);
});

test('TOTP volgt RFC 6238 (testvector) en base32 rondt netjes af', () => {
  const secret = Buffer.from('12345678901234567890');
  assert.equal(totpCode(secret, 59_000), '287082');
  assert.equal(totpCode(secret, 1111111109_000), '081804');
  assert.deepEqual(base32Decode(base32Encode(secret)), secret);
  assert.equal(base32Encode(Buffer.from('foobar')), 'MZXW6YTBOI');
});

test('TOTP: venster van ±1 stap, een code werkt maar één keer', () => {
  const secret = newTotpSecret();
  const t = 1_700_000_000_000;
  const code = totpCode(secret, t);
  assert.equal(verifyTotp(secret, code, t, 0).ok, true);
  assert.equal(verifyTotp(secret, code, t + 30_000, 0).ok, true);
  assert.equal(verifyTotp(secret, code, t + 90_000, 0).ok, false);
  assert.equal(verifyTotp(secret, '12345', t, 0).ok, false);
  const first = verifyTotp(secret, code, t, 0);
  assert.equal(verifyTotp(secret, code, t, first.step).ok, false, 'hergebruik moet falen');
});

test('inloggen met TOTP: zonder of met foute code mislukt, met goede code lukt, hergebruik niet', () => {
  const { db, cleanup } = tempDb();
  try {
    const key = Buffer.alloc(32, 7);
    createAdmin(db, 'twan', 'een-lang-wachtwoord-123');
    const secret = newTotpSecret();
    assert.equal(totpEnabled(db), false);
    enableTotp(db, key, secret, totpCode(secret, 1_700_000_000_000), 1_700_000_000_000);
    assert.equal(totpEnabled(db), true);
    const t = 1_700_000_100_000;
    assert.equal(login(db, '1.2.3.4', 'ua', 'twan', 'een-lang-wachtwoord-123', t, { key }), null);
    assert.equal(login(db, '1.2.3.4', 'ua', 'twan', 'een-lang-wachtwoord-123', t), null, 'zonder TOTP-context nooit toegang');
    assert.equal(login(db, '1.2.3.4', 'ua', 'twan', 'een-lang-wachtwoord-123', t, { key, code: '000000' }), null);
    assert.ok(login(db, '1.2.3.4', 'ua', 'twan', 'een-lang-wachtwoord-123', t, { key, code: totpCode(secret, t) }));
    assert.equal(login(db, '1.2.3.4', 'ua', 'twan', 'een-lang-wachtwoord-123', t + 1000, { key, code: totpCode(secret, t) }), null, 'dezelfde code opnieuw');
    disableTotp(db);
    assert.ok(login(db, '5.6.7.8', 'ua', 'twan', 'een-lang-wachtwoord-123', t + 2000, { key }));
  } finally { cleanup(); }
});

test('enableTotp weigert een verkeerde bevestigingscode', () => {
  const { db, cleanup } = tempDb();
  try {
    createAdmin(db, 'twan', 'een-lang-wachtwoord-123');
    assert.throws(() => enableTotp(db, Buffer.alloc(32, 7), newTotpSecret(), '000000', Date.now()), /code/i);
    assert.equal(totpEnabled(db), false);
  } finally { cleanup(); }
});
