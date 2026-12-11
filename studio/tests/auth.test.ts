import { test } from 'node:test';
import assert from 'node:assert/strict';
import { tempDb } from './helpers.ts';
import { hashPassword, verifyPassword, createAdmin, login, getSession, logout, loginAllowed, SESSION_IDLE_MS } from '../src/auth.ts';

const PW = 'een-lang-wachtwoord-123';

test('wachtwoorden worden gehasht met scrypt en niet leesbaar opgeslagen', () => {
  const h = hashPassword(PW);
  assert.match(h, /^scrypt\$/);
  assert.ok(!h.includes(PW));
  assert.equal(verifyPassword(PW, h), true);
  assert.equal(verifyPassword('anders', h), false);
  assert.notEqual(hashPassword(PW), h, 'elke hash heeft een eigen salt');
});

test('er kan precies één beheerder bestaan en een zwak wachtwoord wordt geweigerd', () => {
  const { db, cleanup } = tempDb();
  assert.throws(() => createAdmin(db, 'twan', 'kort'), /minimaal 12/);
  createAdmin(db, 'twan', PW);
  assert.throws(() => createAdmin(db, 'ander', PW), /bestaat al/);
  assert.equal((db.prepare('SELECT COUNT(*) AS n FROM admin').get() as { n: number }).n, 1);
  cleanup();
});

test('inloggen geeft een sessie; fout wachtwoord of onbekende gebruiker niet', () => {
  const { db, cleanup } = tempDb();
  createAdmin(db, 'twan', PW);
  assert.equal(login(db, '1.1.1.1', 'ua', 'twan', 'fout-fout-fout-1'), null);
  assert.equal(login(db, '1.1.1.1', 'ua', 'iemand', PW), null);
  const s = login(db, '1.1.1.1', 'ua', 'twan', PW);
  assert.ok(s && s.token.length >= 40 && s.csrf.length >= 32);
  const got = getSession(db, s.token);
  assert.equal(got?.csrf, s.csrf);
  assert.equal(getSession(db, 'verzonnen-token'), null);
  cleanup();
});

test('de sessietoken staat niet in de database, alleen de hash', () => {
  const { db, cleanup } = tempDb();
  createAdmin(db, 'twan', PW);
  const s = login(db, '1.1.1.1', 'ua', 'twan', PW)!;
  const rows = db.prepare('SELECT token_hash FROM sessions').all() as { token_hash: string }[];
  assert.equal(rows.length, 1);
  assert.notEqual(rows[0].token_hash, s.token);
  cleanup();
});

test('uitloggen maakt de sessie ongeldig', () => {
  const { db, cleanup } = tempDb();
  createAdmin(db, 'twan', PW);
  const s = login(db, '1.1.1.1', 'ua', 'twan', PW)!;
  logout(db, s.token);
  assert.equal(getSession(db, s.token), null);
  cleanup();
});

test('een sessie verloopt na inactiviteit', () => {
  const { db, cleanup } = tempDb();
  createAdmin(db, 'twan', PW);
  const t0 = 1_000_000;
  const s = login(db, '1.1.1.1', 'ua', 'twan', PW, t0)!;
  assert.ok(getSession(db, s.token, t0 + SESSION_IDLE_MS - 1000));
  assert.equal(getSession(db, s.token, t0 + SESSION_IDLE_MS * 3), null);
  cleanup();
});

test('na vijf foute pogingen wordt het IP tijdelijk geblokkeerd, ook met het juiste wachtwoord', () => {
  const { db, cleanup } = tempDb();
  createAdmin(db, 'twan', PW);
  const t0 = 5_000_000;
  for (let i = 0; i < 5; i++) assert.equal(login(db, '9.9.9.9', 'ua', 'twan', 'fout-fout-fout-1', t0 + i), null);
  assert.equal(loginAllowed(db, '9.9.9.9', t0 + 10).allowed, false);
  assert.equal(login(db, '9.9.9.9', 'ua', 'twan', PW, t0 + 20), null);
  assert.equal(loginAllowed(db, '8.8.8.8', t0 + 10).allowed, true, 'een ander IP is niet geblokkeerd');
  assert.equal(loginAllowed(db, '9.9.9.9', t0 + 16 * 60_000).allowed, true, 'na het venster mag het weer');
  cleanup();
});
