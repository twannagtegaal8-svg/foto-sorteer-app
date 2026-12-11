import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';
import { now, parseJson, type Db } from './db.ts';

const key = (secret: Buffer): Buffer => Buffer.concat([secret, Buffer.alloc(32)]).subarray(0, 32);

export function seal(secret: Buffer, value: unknown): string {
  const iv = randomBytes(12);
  const c = createCipheriv('aes-256-gcm', key(secret), iv);
  const enc = Buffer.concat([c.update(JSON.stringify(value), 'utf8'), c.final()]);
  return [iv, c.getAuthTag(), enc].map(b => b.toString('base64')).join('.');
}

export function unseal<T>(secret: Buffer, sealed: string): T | null {
  try {
    const [iv, tag, enc] = sealed.split('.').map(s => Buffer.from(s, 'base64'));
    const d = createDecipheriv('aes-256-gcm', key(secret), iv);
    d.setAuthTag(tag);
    return JSON.parse(Buffer.concat([d.update(enc), d.final()]).toString('utf8')) as T;
  } catch { return null; }
}

export function saveCredentials(db: Db, secret: Buffer, platform: string, data: unknown): void {
  db.prepare('INSERT INTO credentials (platform, data, updated_at) VALUES (?, ?, ?) ON CONFLICT(platform) DO UPDATE SET data = excluded.data, updated_at = excluded.updated_at').run(platform, seal(secret, data), now());
}
export function loadCredentials<T>(db: Db, secret: Buffer, platform: string): T | null {
  const row = db.prepare('SELECT data FROM credentials WHERE platform = ?').get(platform) as { data: string } | undefined;
  return row ? unseal<T>(secret, row.data) : null;
}
void parseJson;
