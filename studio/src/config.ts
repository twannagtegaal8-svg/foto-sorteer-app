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
  /**
   * Which reverse proxy sits in front of the studio, and therefore which header names the real visitor.
   * 'none': nothing (every header is ignored). 'caddy': X-Forwarded-For as set by Caddy. 'cloudflare': CF-Connecting-IP, then X-Forwarded-For.
   * Headers are only believed when the connection itself comes from this machine (loopback).
   */
  proxy: ProxyMode;
  /** Extra origins (besides the request's own host and the public URL) that may send state-changing requests. */
  allowedOrigins: string[];
  /** Host names (no port) this server answers to. Anything else gets a 404, which blocks DNS-rebinding attacks. */
  allowedHosts: string[];
  /** Key that encrypts stored platform tokens. */
  secret: Buffer;
  /** Public address of the studio, used for OAuth redirects, e.g. https://studio.mapjesmaker.nl/admin */
  publicUrl: string;
  /** Paid AI providers stay off until this is explicitly switched on. */
  allowPaidProviders: boolean;
  anthropicApiKey: string;
  ffmpeg: string;
  ffprobe: string;
  /** Directory with the Mapjesmaker design tokens and font, served to the logged-in admin only. */
  designDir: string;
  workerConcurrency: number;
  /** How many ffmpeg processes may run at the same time (each one needs a few hundred MB of RAM). */
  ffmpegParallel: number;
  /** Threads per ffmpeg process. */
  ffmpegThreads: number;
  /** Scheduling priority of ffmpeg (0 = normal, 19 = lowest), so rendering never starves the web server or SSH. */
  ffmpegNice: number;
  /** A render is refused when the data disk has less free space than this (MB). */
  minFreeDiskMb: number;
  /** A render waits (up to two minutes) while less memory than this (MB) is available. */
  minFreeMemMb: number;
}

export type ProxyMode = 'none' | 'caddy' | 'cloudflare';

const LOCAL_HOSTS = ['localhost', '127.0.0.1', '[::1]', '::1'];

function int(v: string | undefined, fallback: number, min: number, max: number, name: string): number {
  if (v === undefined || v === '') return fallback;
  const n = Number(v);
  if (!Number.isInteger(n) || n < min || n > max) throw new Error(`${name} moet een geheel getal tussen ${min} en ${max} zijn`);
  return n;
}

function proxyMode(env: NodeJS.ProcessEnv): ProxyMode {
  const raw = (env.STUDIO_PROXY ?? '').trim().toLowerCase();
  if (raw) {
    if (raw === 'none' || raw === 'caddy' || raw === 'cloudflare') return raw;
    throw new Error(`STUDIO_PROXY moet none, caddy of cloudflare zijn (kreeg "${raw}")`);
  }
  // Older setting from the Cloudflare Tunnel preparation: it meant "believe the Cloudflare headers".
  return bool(env.STUDIO_TRUST_PROXY, false) ? 'cloudflare' : 'none';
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
    // 'wx' = create only if it does not exist yet. The server and the worker start at the same moment on a fresh install;
    // the one that loses the race simply reads the key the other one wrote.
    try { writeFileSync(file, randomBytes(32).toString('hex'), { mode: 0o600, flag: 'wx' }); } catch (e) { if ((e as NodeJS.ErrnoException).code !== 'EEXIST') throw e; }
    try { chmodSync(file, 0o600); } catch { /* best effort */ }
    secret = Buffer.from(readFileSync(file, 'utf8').trim(), 'hex');
  }
  const publicUrl = overrides.publicUrl ?? env.STUDIO_PUBLIC_URL ?? `http://${host}:${Number(env.STUDIO_PORT ?? 8787)}/admin`;
  let publicHost = '';
  try { publicHost = new URL(publicUrl).hostname.toLowerCase(); } catch { /* invalid URL: only local names stay allowed */ }
  const explicitHosts = (env.STUDIO_ALLOWED_HOSTS ?? '').split(',').map(s => s.trim().toLowerCase()).filter(Boolean);
  const allowedHosts = overrides.allowedHosts ?? (explicitHosts.length ? explicitHosts : [...new Set([publicHost, ...LOCAL_HOSTS].filter(Boolean))]);
  return {
    dataDir, host, allowedHosts,
    port: overrides.port ?? Number(env.STUDIO_PORT ?? 8787),
    // Secure whenever the public address is https, even though the server itself only listens on localhost behind the tunnel.
    cookieSecure: overrides.cookieSecure ?? bool(env.STUDIO_COOKIE_SECURE, !local || publicUrl.startsWith('https://')),
    proxy: overrides.proxy ?? proxyMode(env),
    allowedOrigins: overrides.allowedOrigins ?? (env.STUDIO_ALLOWED_ORIGINS ?? '').split(',').map(s => s.trim()).filter(Boolean),
    secret,
    publicUrl,
    allowPaidProviders: overrides.allowPaidProviders ?? bool(env.STUDIO_ALLOW_PAID_PROVIDERS, false),
    anthropicApiKey: overrides.anthropicApiKey ?? env.ANTHROPIC_API_KEY ?? '',
    ffmpeg: overrides.ffmpeg ?? env.FFMPEG_PATH ?? 'ffmpeg',
    ffprobe: overrides.ffprobe ?? env.FFPROBE_PATH ?? 'ffprobe',
    // The studio carries its own copy of the design tokens and the font: it does not read anything from the photo app.
    designDir: overrides.designDir ?? env.STUDIO_DESIGN_DIR ?? resolve(import.meta.dirname, '..', 'ui', 'design'),
    workerConcurrency: overrides.workerConcurrency ?? int(env.STUDIO_WORKER_CONCURRENCY, 2, 1, 8, 'STUDIO_WORKER_CONCURRENCY'),
    ffmpegParallel: overrides.ffmpegParallel ?? int(env.STUDIO_FFMPEG_PARALLEL, 1, 1, 8, 'STUDIO_FFMPEG_PARALLEL'),
    ffmpegThreads: overrides.ffmpegThreads ?? int(env.STUDIO_FFMPEG_THREADS, 2, 1, 16, 'STUDIO_FFMPEG_THREADS'),
    ffmpegNice: overrides.ffmpegNice ?? int(env.STUDIO_FFMPEG_NICE, 10, 0, 19, 'STUDIO_FFMPEG_NICE'),
    minFreeDiskMb: overrides.minFreeDiskMb ?? int(env.STUDIO_MIN_FREE_DISK_MB, 2048, 0, 10_000_000, 'STUDIO_MIN_FREE_DISK_MB'),
    minFreeMemMb: overrides.minFreeMemMb ?? int(env.STUDIO_MIN_FREE_MEM_MB, 350, 0, 1_000_000, 'STUDIO_MIN_FREE_MEM_MB'),
  };
}
