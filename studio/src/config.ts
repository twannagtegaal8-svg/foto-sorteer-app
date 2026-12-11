import { mkdirSync, existsSync, readFileSync, writeFileSync, chmodSync } from 'node:fs';
import { randomBytes } from 'node:crypto';
import { resolve, join } from 'node:path';

/** All runtime settings. Everything is read once at start-up from the environment. */
export interface Config {
  /** Where the database, videos and the encryption key live. Never inside the public repo. */
  dataDir: string;
  host: string;
  port: number;
  /** Session cookie gets the Secure flag. On by default; off only for plain-http localhost. */
  cookieSecure: boolean;
  /** Believe X-Forwarded-For (only when a reverse proxy you control sits in front). */
  trustProxy: boolean;
  /** Extra origins (besides the request's own host) that may send state-changing requests. */
  allowedOrigins: string[];
  /** Key that encrypts stored platform tokens. */
  secret: Buffer;
  /** Public address of the studio, used for OAuth redirects, e.g. https://mapjesmaker.nl/admin */
  publicUrl: string;
  /** Paid AI providers stay off until this is explicitly switched on. */
  allowPaidProviders: boolean;
  anthropicApiKey: string;
  ffmpeg: string;
  ffprobe: string;
  /** Directory with the Mapjesmaker design tokens and font, served to the logged-in admin only. */
  designDir: string;
  workerConcurrency: number;
}

function bool(v: string | undefined, fallback: boolean): boolean {
  if (v === undefined || v === '') return fallback;
  return ['1', 'true', 'yes', 'on'].includes(v.toLowerCase());
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env, overrides: Partial<Config> = {}): Config {
  const dataDir = resolve(overrides.dataDir ?? env.STUDIO_DATA_DIR ?? join(import.meta.dirname, '..', 'data'));
  mkdirSync(join(dataDir, 'videos'), { recursive: true });
  const host = overrides.host ?? env.STUDIO_HOST ?? '127.0.0.1';
  const local = host === '127.0.0.1' || host === 'localhost' || host === '::1';
  let secret: Buffer;
  if (overrides.secret) secret = overrides.secret;
  else if (env.STUDIO_SECRET) secret = Buffer.from(env.STUDIO_SECRET.padEnd(32, '0').slice(0, 64));
  else {
    const file = join(dataDir, 'secret.key');
    if (!existsSync(file)) { writeFileSync(file, randomBytes(32).toString('hex'), { mode: 0o600 }); try { chmodSync(file, 0o600); } catch { /* best effort */ } }
    secret = Buffer.from(readFileSync(file, 'utf8').trim(), 'hex');
  }
  return {
    dataDir, host,
    port: overrides.port ?? Number(env.STUDIO_PORT ?? 8787),
    cookieSecure: overrides.cookieSecure ?? bool(env.STUDIO_COOKIE_SECURE, !local),
    trustProxy: overrides.trustProxy ?? bool(env.STUDIO_TRUST_PROXY, false),
    allowedOrigins: overrides.allowedOrigins ?? (env.STUDIO_ALLOWED_ORIGINS ?? '').split(',').map(s => s.trim()).filter(Boolean),
    secret,
    publicUrl: overrides.publicUrl ?? env.STUDIO_PUBLIC_URL ?? `http://${host}:${Number(env.STUDIO_PORT ?? 8787)}/admin`,
    allowPaidProviders: overrides.allowPaidProviders ?? bool(env.STUDIO_ALLOW_PAID_PROVIDERS, false),
    anthropicApiKey: overrides.anthropicApiKey ?? env.ANTHROPIC_API_KEY ?? '',
    ffmpeg: overrides.ffmpeg ?? env.FFMPEG_PATH ?? 'ffmpeg',
    ffprobe: overrides.ffprobe ?? env.FFPROBE_PATH ?? 'ffprobe',
    designDir: overrides.designDir ?? resolve(import.meta.dirname, '..', '..', 'src', 'styles'),
    workerConcurrency: overrides.workerConcurrency ?? Number(env.STUDIO_WORKER_CONCURRENCY ?? 2),
  };
}
