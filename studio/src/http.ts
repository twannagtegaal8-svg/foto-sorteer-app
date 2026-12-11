import type { IncomingMessage, ServerResponse } from 'node:http';
import { isIP } from 'node:net';
import { createReadStream, statSync } from 'node:fs';
import type { Config } from './config.ts';
import type { Db } from './db.ts';
import type { Session } from './auth.ts';

export const COOKIE = 'studio_session';
const MAX_BODY = 64 * 1024;

export class HttpError extends Error {
  status: number;
  constructor(status: number, message: string) { super(message); this.status = status; }
}

export interface RouteCtx {
  req: IncomingMessage; res: ServerResponse; url: URL; params: Record<string, string>;
  cfg: Config; db: Db; ip: string;
  /** Present on every route except the few public ones. */
  session: Session | null; token: string | undefined;
  body(): Promise<Record<string, unknown>>;
}
export type Handler = (rc: RouteCtx) => void | Promise<void>;
interface Route { method: string; re: RegExp; keys: string[]; handler: Handler; auth: boolean }

export class Router {
  routes: Route[] = [];
  add(method: string, path: string, handler: Handler, opts: { auth?: boolean } = {}): void {
    const keys: string[] = [];
    const re = new RegExp('^' + path.replace(/:([a-z]+)/gi, (_m, k: string) => { keys.push(k); return '([^/]+)'; }) + '/?$');
    this.routes.push({ method, re, keys, handler, auth: opts.auth !== false });
  }
  get(p: string, h: Handler, o?: { auth?: boolean }): void { this.add('GET', p, h, o); }
  post(p: string, h: Handler, o?: { auth?: boolean }): void { this.add('POST', p, h, o); }
  put(p: string, h: Handler, o?: { auth?: boolean }): void { this.add('PUT', p, h, o); }
  match(method: string, path: string): { route: Route; params: Record<string, string> } | 'wrong-method' | null {
    let pathHit = false;
    for (const route of this.routes) {
      const m = route.re.exec(path);
      if (!m) continue;
      pathHit = true;
      if (route.method !== method) continue;
      const params: Record<string, string> = {};
      route.keys.forEach((k, i) => { params[k] = decodeURIComponent(m[i + 1]); });
      return { route, params };
    }
    return pathHit ? 'wrong-method' : null;
  }
}

export const SECURITY_HEADERS: Record<string, string> = {
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
  'Referrer-Policy': 'no-referrer',
  'X-Robots-Tag': 'noindex, nofollow, noarchive',
  'Cross-Origin-Opener-Policy': 'same-origin',
  'Cross-Origin-Resource-Policy': 'same-origin',
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=()',
  'Content-Security-Policy': "default-src 'self'; img-src 'self' data: blob:; media-src 'self' blob:; style-src 'self' 'unsafe-inline'; script-src 'self'; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'",
};

export function send(res: ServerResponse, status: number, body: string | Buffer, headers: Record<string, string> = {}): void {
  res.writeHead(status, { ...SECURITY_HEADERS, 'Cache-Control': 'no-store', ...headers });
  res.end(body);
}
export function sendJson(res: ServerResponse, status: number, data: unknown, headers: Record<string, string> = {}): void {
  send(res, status, JSON.stringify(data), { 'Content-Type': 'application/json; charset=utf-8', ...headers });
}

export function parseCookies(header: string | undefined): Record<string, string> {
  const out: Record<string, string> = {};
  for (const part of (header ?? '').split(';')) {
    const i = part.indexOf('=');
    if (i > 0) out[part.slice(0, i).trim()] = decodeURIComponent(part.slice(i + 1).trim());
  }
  return out;
}

export function sessionCookie(cfg: Config, token: string, maxAgeSec: number): string {
  return `${COOKIE}=${token}; Path=/admin; HttpOnly; SameSite=Strict; Max-Age=${maxAgeSec}${cfg.cookieSecure ? '; Secure' : ''}`;
}

/** True when the Host header names this studio (or a local name). A page on another site that rebinds its DNS to 127.0.0.1 is refused here. */
export function hostAllowed(req: IncomingMessage, cfg: Config): boolean {
  const raw = String(req.headers.host ?? '').toLowerCase();
  if (!raw) return false;
  const name = raw.startsWith('[') ? raw.slice(0, raw.indexOf(']') + 1) : raw.replace(/:\d+$/, '');
  return cfg.allowedHosts.includes(name);
}

const isLoopback = (addr: string | undefined): boolean => !!addr && (addr === '::1' || addr === '127.0.0.1' || addr.startsWith('127.') || addr === '::ffff:127.0.0.1');

/**
 * The address the login limit counts. Behind a proxy on this machine the headers name the real visitor; they are only believed
 * when the connection comes from this machine too, so nobody can talk to the studio directly and claim to be someone else.
 */
export function clientIp(req: IncomingMessage, cfg: Config): string {
  const peer = req.socket.remoteAddress ?? 'unknown';
  if (cfg.proxy === 'none' || !isLoopback(peer)) return peer;
  if (cfg.proxy === 'cloudflare') {
    // The Cloudflare edge sets this header and cloudflared passes it on.
    const cf = String(req.headers['cf-connecting-ip'] ?? '').trim();
    if (cf && isIP(cf)) return cf;
  }
  // Caddy ignores any X-Forwarded-For the visitor sent and sets its own; the last entry is the one the proxy itself saw.
  const xff = String(req.headers['x-forwarded-for'] ?? '').split(',').map(s => s.trim()).filter(Boolean);
  const last = xff[xff.length - 1];
  if (last && isIP(last)) return last;
  return peer;
}

function publicOrigin(cfg: Config): string { try { return new URL(cfg.publicUrl).origin; } catch { return ''; } }

export function originAllowed(req: IncomingMessage, cfg: Config): boolean {
  const origin = req.headers.origin;
  if (!origin) return true; // not a browser cross-site request; the CSRF token still applies
  try {
    const o = new URL(String(origin));
    return o.host === req.headers.host || cfg.allowedOrigins.includes(o.origin) || o.origin === publicOrigin(cfg);
  } catch { return false; }
}

export async function readJson(req: IncomingMessage): Promise<Record<string, unknown>> {
  if (!String(req.headers['content-type'] ?? '').toLowerCase().startsWith('application/json')) throw new HttpError(415, 'Alleen JSON');
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const c of req) {
    size += (c as Buffer).length;
    if (size > MAX_BODY) throw new HttpError(413, 'Te groot');
    chunks.push(c as Buffer);
  }
  if (!size) return {};
  try {
    const v = JSON.parse(Buffer.concat(chunks).toString('utf8'));
    if (!v || typeof v !== 'object' || Array.isArray(v)) throw new Error('x');
    return v as Record<string, unknown>;
  } catch { throw new HttpError(400, 'Ongeldige JSON'); }
}

/** Serves a file with Range support (needed for video scrubbing). The caller has already checked the path. */
export function sendFile(req: IncomingMessage, res: ServerResponse, file: string, type: string, cache = 'no-store'): void {
  let st;
  try { st = statSync(file); } catch { send(res, 404, 'Niet gevonden'); return; }
  const base = { ...SECURITY_HEADERS, 'Content-Type': type, 'Accept-Ranges': 'bytes', 'Cache-Control': cache };
  const range = /^bytes=(\d*)-(\d*)$/.exec(String(req.headers.range ?? ''));
  if (range && (range[1] || range[2])) {
    let start = range[1] ? Number(range[1]) : Math.max(0, st.size - Number(range[2]));
    let end = range[1] && range[2] ? Number(range[2]) : st.size - 1;
    end = Math.min(end, st.size - 1);
    if (start > end || start >= st.size) { res.writeHead(416, { ...base, 'Content-Range': `bytes */${st.size}` }); res.end(); return; }
    res.writeHead(206, { ...base, 'Content-Range': `bytes ${start}-${end}/${st.size}`, 'Content-Length': String(end - start + 1) });
    createReadStream(file, { start, end }).pipe(res);
    return;
  }
  res.writeHead(200, { ...base, 'Content-Length': String(st.size) });
  createReadStream(file).pipe(res);
}
