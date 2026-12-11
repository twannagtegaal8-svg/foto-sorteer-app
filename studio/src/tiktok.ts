import { readFileSync, statSync } from 'node:fs';
import { randomBytes } from 'node:crypto';
import type { Config } from './config.ts';
import { loadCredentials, saveCredentials } from './secrets.ts';
import type { Db } from './db.ts';

/**
 * TikTok Content Posting API adapter (official API only; no scraping, no browser automation).
 *
 * Status: written against TikTok's published documentation, never run against the live TikTok API (no credentials exist yet).
 * Endpoints for the token exchange and the status values are from memory of the docs and must be checked when the app is registered.
 * An app TikTok has not audited can only post privately, so the default privacy is SELF_ONLY and the default mode is "inbox"
 * (upload as a draft that the owner finishes inside TikTok).
 */
export interface TikTokCreds { accessToken?: string; refreshToken?: string; expiresAt?: number; openId?: string; scope?: string; state?: string; clientKey?: string; clientSecret?: string }

export const TIKTOK_BASE = 'https://open.tiktokapis.com';
export const TIKTOK_AUTH = 'https://www.tiktok.com/v2/auth/authorize/';
const SCOPES = 'user.info.basic,video.upload,video.publish';

export class TikTok {
  cfg: Config; db: Db; fetchFn: typeof fetch; base: string;
  constructor(cfg: Config, db: Db, opts: { fetch?: typeof fetch; base?: string } = {}) { this.cfg = cfg; this.db = db; this.fetchFn = opts.fetch ?? fetch; this.base = opts.base ?? TIKTOK_BASE; }

  private creds(): TikTokCreds { return loadCredentials<TikTokCreds>(this.db, this.cfg.secret, 'tiktok') ?? {}; }
  private save(c: TikTokCreds): void { saveCredentials(this.db, this.cfg.secret, 'tiktok', c); }
  private clientKey(): string { return process.env.TIKTOK_CLIENT_KEY ?? this.creds().clientKey ?? ''; }
  private clientSecret(): string { return process.env.TIKTOK_CLIENT_SECRET ?? this.creds().clientSecret ?? ''; }

  /** The app is registered with TikTok (client key and secret known). */
  appConfigured(): boolean { return !!this.clientKey() && !!this.clientSecret(); }
  /** The owner has connected their account. */
  connected(): boolean { const c = this.creds(); return !!c.refreshToken || !!c.accessToken; }
  ready(): boolean { return this.appConfigured() && this.connected(); }

  status(): { appConfigured: boolean; connected: boolean; scope?: string; openId?: string; expiresAt?: number } {
    const c = this.creds();
    return { appConfigured: this.appConfigured(), connected: this.connected(), scope: c.scope, openId: c.openId, expiresAt: c.expiresAt };
  }

  redirectUri(): string { return `${this.cfg.publicUrl.replace(/\/$/, '')}/api/tiktok/callback`; }

  authUrl(): string {
    const state = randomBytes(16).toString('base64url');
    this.save({ ...this.creds(), state });
    const u = new URL(TIKTOK_AUTH);
    u.search = new URLSearchParams({ client_key: this.clientKey(), scope: SCOPES, response_type: 'code', redirect_uri: this.redirectUri(), state }).toString();
    return u.toString();
  }

  async exchangeCode(code: string, state: string): Promise<void> {
    const c = this.creds();
    if (!c.state || c.state !== state) throw new Error('Ongeldige state: koppelen afgebroken');
    const r = await this.token({ grant_type: 'authorization_code', code, redirect_uri: this.redirectUri() });
    this.save({ ...c, state: undefined, ...r });
  }

  private async token(params: Record<string, string>): Promise<TikTokCreds> {
    const res = await this.fetchFn(`${this.base}/v2/oauth/token/`, {
      method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded', 'Cache-Control': 'no-cache' },
      body: new URLSearchParams({ client_key: this.clientKey(), client_secret: this.clientSecret(), ...params }).toString(),
    });
    const j = await res.json() as { access_token?: string; refresh_token?: string; expires_in?: number; open_id?: string; scope?: string; error?: string; error_description?: string };
    if (!res.ok || !j.access_token) throw new Error(`TikTok-koppeling mislukt: ${j.error_description ?? j.error ?? res.status}`);
    return { accessToken: j.access_token, refreshToken: j.refresh_token, expiresAt: Date.now() + (j.expires_in ?? 86400) * 1000, openId: j.open_id, scope: j.scope };
  }

  private async accessToken(): Promise<string> {
    const c = this.creds();
    if (c.accessToken && c.expiresAt && c.expiresAt - 60_000 > Date.now()) return c.accessToken;
    if (!c.refreshToken) throw new Error('TikTok is niet gekoppeld');
    const r = await this.token({ grant_type: 'refresh_token', refresh_token: c.refreshToken });
    this.save({ ...c, ...r, refreshToken: r.refreshToken ?? c.refreshToken });
    return r.accessToken!;
  }

  private async api<T>(path: string, body: unknown): Promise<T> {
    const res = await this.fetchFn(`${this.base}${path}`, {
      method: 'POST', headers: { Authorization: `Bearer ${await this.accessToken()}`, 'Content-Type': 'application/json; charset=UTF-8' }, body: JSON.stringify(body),
    });
    const j = await res.json() as T & { error?: { code?: string; message?: string } };
    if (!res.ok || (j.error?.code && j.error.code !== 'ok')) throw new Error(`TikTok: ${j.error?.code ?? res.status} ${j.error?.message ?? ''}`.trim());
    return j;
  }

  /** Must be called before a direct post: tells which privacy levels this creator may use. */
  async creatorInfo(): Promise<{ privacy_level_options: string[]; max_video_post_duration_sec?: number }> {
    const j = await this.api<{ data: { privacy_level_options: string[]; max_video_post_duration_sec?: number } }>('/v2/post/publish/creator_info/query/', {});
    return j.data;
  }

  /** Uploads the video file and returns TikTok's publish id. mode "inbox" = draft in the owner's TikTok inbox. */
  async upload(file: string, post: { title: string; privacy: string }, mode: 'inbox' | 'direct'): Promise<string> {
    const size = statSync(file).size;
    if (size > 60 * 1024 * 1024) throw new Error('Video is te groot voor één upload (max 60 MB)');
    let init;
    if (mode === 'direct') {
      const info = await this.creatorInfo();
      const privacy = info.privacy_level_options.includes(post.privacy) ? post.privacy : info.privacy_level_options.includes('SELF_ONLY') ? 'SELF_ONLY' : info.privacy_level_options[0];
      init = await this.api<{ data: { publish_id: string; upload_url: string } }>('/v2/post/publish/video/init/', {
        post_info: { title: post.title.slice(0, 2200), privacy_level: privacy, disable_duet: false, disable_comment: false, disable_stitch: false },
        source_info: { source: 'FILE_UPLOAD', video_size: size, chunk_size: size, total_chunk_count: 1 },
      });
    } else {
      init = await this.api<{ data: { publish_id: string; upload_url: string } }>('/v2/post/publish/inbox/video/init/', {
        source_info: { source: 'FILE_UPLOAD', video_size: size, chunk_size: size, total_chunk_count: 1 },
      });
    }
    const put = await this.fetchFn(init.data.upload_url, {
      method: 'PUT', headers: { 'Content-Type': 'video/mp4', 'Content-Length': String(size), 'Content-Range': `bytes 0-${size - 1}/${size}` }, body: readFileSync(file),
    });
    if (!put.ok) throw new Error(`Uploaden naar TikTok mislukt (${put.status})`);
    return init.data.publish_id;
  }

  async publishStatus(publishId: string): Promise<{ status: string; fail_reason?: string; publicaly_available_post_id?: string[] }> {
    return (await this.api<{ data: { status: string; fail_reason?: string; publicaly_available_post_id?: string[] } }>('/v2/post/publish/status/fetch/', { publish_id: publishId })).data;
  }
}
