import { scryptSync, randomBytes, timingSafeEqual, createHash } from 'node:crypto';
import { now, type Db } from './db.ts';

export const SESSION_IDLE_MS = 12 * 60 * 60 * 1000;
export const SESSION_MAX_MS = 7 * 24 * 60 * 60 * 1000;
export const MIN_PASSWORD = 12;
const RATE_WINDOW_MS = 15 * 60 * 1000;
const MAX_FAILS_PER_IP = 5;
const MAX_FAILS_GLOBAL = 40;

const N = 1 << 15, R = 8, P = 1, KEYLEN = 64;

export function hashPassword(pw: string): string {
  const salt = randomBytes(16);
  const key = scryptSync(pw, salt, KEYLEN, { N, r: R, p: P, maxmem: 128 * N * R * 2 });
  return `scrypt$${N}$${R}$${P}$${salt.toString('base64')}$${key.toString('base64')}`;
}

export function verifyPassword(pw: string, stored: string): boolean {
  const [alg, n, r, p, salt, key] = stored.split('$');
  if (alg !== 'scrypt' || !salt || !key) return false;
  const expected = Buffer.from(key, 'base64');
  const got = scryptSync(pw, Buffer.from(salt, 'base64'), expected.length, { N: Number(n), r: Number(r), p: Number(p), maxmem: 128 * Number(n) * Number(r) * 2 });
  return got.length === expected.length && timingSafeEqual(got, expected);
}

// Used to spend the same time on an unknown username as on a real one.
const DUMMY_HASH = hashPassword('niet-een-echt-wachtwoord');

const sha = (s: string): string => createHash('sha256').update(s).digest('hex');

export function adminExists(db: Db): boolean {
  return !!db.prepare('SELECT 1 FROM admin WHERE id = 1').get();
}

/** Creates the one and only admin. Only the command line calls this; there is no HTTP route for it. */
export function createAdmin(db: Db, username: string, password: string): void {
  if (password.length < MIN_PASSWORD) throw new Error(`Wachtwoord moet minimaal ${MIN_PASSWORD} tekens hebben`);
  if (!/^[a-zA-Z0-9._@-]{3,64}$/.test(username)) throw new Error('Gebruikersnaam: 3-64 tekens (letters, cijfers, . _ @ -)');
  if (adminExists(db)) throw new Error('Er bestaat al een beheerdersaccount');
  db.prepare('INSERT INTO admin (id, username, password_hash, created_at) VALUES (1, ?, ?, ?)').run(username, hashPassword(password), now());
}

export function resetAdminPassword(db: Db, password: string): void {
  if (password.length < MIN_PASSWORD) throw new Error(`Wachtwoord moet minimaal ${MIN_PASSWORD} tekens hebben`);
  if (!adminExists(db)) throw new Error('Er is nog geen beheerdersaccount');
  db.prepare('UPDATE admin SET password_hash = ? WHERE id = 1').run(hashPassword(password));
  db.prepare('DELETE FROM sessions').run(); // everyone is logged out after a reset
}

export function loginAllowed(db: Db, ip: string, at = now()): { allowed: boolean; retryAfterSec: number } {
  const since = at - RATE_WINDOW_MS;
  const perIp = db.prepare('SELECT COUNT(*) AS n, MIN(ts) AS first FROM login_attempts WHERE ip = ? AND ok = 0 AND ts > ?').get(ip, since) as { n: number; first: number | null };
  const global = (db.prepare('SELECT COUNT(*) AS n FROM login_attempts WHERE ok = 0 AND ts > ?').get(at - 60 * 60 * 1000) as { n: number }).n;
  if (perIp.n >= MAX_FAILS_PER_IP) return { allowed: false, retryAfterSec: Math.max(1, Math.ceil(((perIp.first ?? at) + RATE_WINDOW_MS - at) / 1000)) };
  if (global >= MAX_FAILS_GLOBAL) return { allowed: false, retryAfterSec: 600 };
  return { allowed: true, retryAfterSec: 0 };
}

export interface NewSession { token: string; csrf: string; expiresAt: number }

export function login(db: Db, ip: string, ua: string, username: string, password: string, at = now()): NewSession | null {
  if (!loginAllowed(db, ip, at).allowed) return null;
  const row = db.prepare('SELECT username, password_hash FROM admin WHERE id = 1').get() as { username: string; password_hash: string } | undefined;
  const nameOk = !!row && row.username === username;
  const pwOk = verifyPassword(password, row && nameOk ? row.password_hash : DUMMY_HASH);
  const ok = nameOk && pwOk;
  db.prepare('INSERT INTO login_attempts (ip, ts, ok) VALUES (?, ?, ?)').run(ip, at, ok ? 1 : 0);
  db.prepare('DELETE FROM login_attempts WHERE ts < ?').run(at - 24 * 60 * 60 * 1000);
  if (!ok) return null;
  const token = randomBytes(32).toString('base64url');
  const csrf = randomBytes(24).toString('base64url');
  db.prepare('DELETE FROM sessions WHERE expires_at < ?').run(at);
  db.prepare('INSERT INTO sessions (token_hash, csrf, created_at, last_seen, expires_at, ip, ua) VALUES (?, ?, ?, ?, ?, ?, ?)')
    .run(sha(token), csrf, at, at, at + SESSION_MAX_MS, ip, ua.slice(0, 200));
  return { token, csrf, expiresAt: at + SESSION_MAX_MS };
}

export interface Session { csrf: string; createdAt: number }

export function getSession(db: Db, token: string | undefined, at = now()): Session | null {
  if (!token || token.length > 200) return null;
  const row = db.prepare('SELECT csrf, created_at, last_seen, expires_at FROM sessions WHERE token_hash = ?').get(sha(token)) as
    { csrf: string; created_at: number; last_seen: number; expires_at: number } | undefined;
  if (!row) return null;
  if (row.expires_at < at || row.last_seen + SESSION_IDLE_MS < at) { db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(sha(token)); return null; }
  if (at - row.last_seen > 60_000) db.prepare('UPDATE sessions SET last_seen = ? WHERE token_hash = ?').run(at, sha(token));
  return { csrf: row.csrf, createdAt: row.created_at };
}

export function logout(db: Db, token: string | undefined): void {
  if (token) db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(sha(token));
}

export function safeEqual(a: string, b: string): boolean {
  const x = Buffer.from(a), y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}
