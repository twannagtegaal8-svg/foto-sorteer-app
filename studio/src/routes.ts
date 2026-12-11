import { join } from 'node:path';
import type { Config } from './config.ts';
import { AGENTS, getSetting, logEvent, now, parseJson, setSetting, type Db } from './db.ts';
import { HttpError, SECURITY_HEADERS, COOKIE, parseCookies, sendFile, sendJson, send, type Router, type RouteCtx } from './http.ts';
import { getSession } from './auth.ts';
import { decide, postingSettings, createPublication, nextSlot, type Decision } from './approvals.ts';
import { cancelProduction, startProduction } from './orchestrator.ts';
import { autopilotSettings } from './scheduler.ts';
import { getProvider } from './providers/index.ts';
import { TikTok } from './tiktok.ts';
import type { ProductionContext } from './types.ts';

const int = (v: unknown, min: number, max: number, name: string): number => {
  const n = Number(v);
  if (!Number.isInteger(n) || n < min || n > max) throw new HttpError(400, `${name} moet een geheel getal van ${min} tot ${max} zijn`);
  return n;
};
const idParam = (rc: RouteCtx): number => { const n = Number(rc.params.id); if (!Number.isInteger(n) || n < 1) throw new HttpError(400, 'Ongeldig id'); return n; };
const one = <T>(db: Db, sql: string, ...p: (string | number)[]): T => db.prepare(sql).get(...p) as T;

interface VideoDb { id: number; production_id: number; revision: number; file: string; thumb: string | null; duration: number; width: number; height: number; size: number; title: string; caption: string; hashtags: string; script: string | null; audio_info: string | null; qc: string | null; qc_passed: number; status: string; created_at: number; decided_at: number | null; decision_note: string | null }

function videoJson(v: VideoDb): Record<string, unknown> {
  return {
    id: v.id, productionId: v.production_id, revision: v.revision, title: v.title, caption: v.caption, hashtags: parseJson<string[]>(v.hashtags, []),
    duration: v.duration, width: v.width, height: v.height, size: v.size, status: v.status, qcPassed: !!v.qc_passed, createdAt: v.created_at, decidedAt: v.decided_at, note: v.decision_note,
    script: parseJson<{ lines?: unknown[]; format?: string }>(v.script, {}), audio: parseJson<Record<string, unknown> | null>(v.audio_info, null), qc: parseJson<Record<string, unknown> | null>(v.qc, null),
    videoUrl: `/admin/api/videos/${v.id}/file`, thumbUrl: `/admin/api/videos/${v.id}/thumb`,
  };
}

export function registerRoutes(router: Router, cfg: Config): void {
  // ---- overview -------------------------------------------------------------------------------------------------
  router.get('/admin/api/dashboard', rc => {
    const { db } = rc;
    const c = (sql: string, ...p: (string | number)[]): number => (one<{ n: number }>(db, sql, ...p)).n;
    const hb = Number(one<{ value: string } | undefined>(db, "SELECT value FROM meta WHERE key = 'worker_heartbeat'")?.value ?? 0);
    const next = one<{ scheduled_at: number } | undefined>(db, "SELECT MIN(scheduled_at) AS scheduled_at FROM publications WHERE status = 'scheduled'");
    sendJson(rc.res, 200, {
      workerAlive: now() - hb < 30_000,
      agents: { total: c('SELECT COUNT(*) AS n FROM agents'), active: c('SELECT COUNT(*) AS n FROM agents WHERE enabled = 1'), working: c("SELECT COUNT(*) AS n FROM agents WHERE status = 'working'"), error: c("SELECT COUNT(*) AS n FROM agents WHERE status = 'error'") },
      productions: { inProgress: c("SELECT COUNT(*) AS n FROM productions WHERE status = 'running'"), awaitingApproval: c("SELECT COUNT(*) AS n FROM productions WHERE status = 'awaiting_approval'"), failed: c("SELECT COUNT(*) AS n FROM productions WHERE status = 'failed'") },
      videos: { finished: c("SELECT COUNT(*) AS n FROM videos WHERE status != 'superseded'"), pendingApproval: c("SELECT COUNT(*) AS n FROM videos WHERE status = 'pending_approval'"), approved: c("SELECT COUNT(*) AS n FROM videos WHERE status IN ('approved','published')") },
      publications: { scheduled: c("SELECT COUNT(*) AS n FROM publications WHERE status = 'scheduled'"), published: c("SELECT COUNT(*) AS n FROM publications WHERE status IN ('published','in_inbox')"), failed: c("SELECT COUNT(*) AS n FROM publications WHERE status = 'failed'"), nextAt: next?.scheduled_at ?? null },
      autopilot: autopilotSettings(db),
      provider: (() => { const p = getProvider(cfg, db); return { name: p.name, paid: p.paid }; })(),
      tiktok: new TikTok(cfg, db).status(),
    });
  });

  // ---- agents ---------------------------------------------------------------------------------------------------
  const agentJson = (a: Record<string, unknown>): Record<string, unknown> => ({
    key: a.key, name: a.name, role: a.role, position: a.position, enabled: !!a.enabled, status: a.status, activity: a.activity, productionId: a.current_production_id,
    lastActive: a.last_active, done: a.tasks_done, failed: a.tasks_failed,
  });
  router.get('/admin/api/agents', rc => {
    sendJson(rc.res, 200, (rc.db.prepare('SELECT * FROM agents ORDER BY position').all() as Record<string, unknown>[]).map(agentJson));
  });
  router.get('/admin/api/agents/:key', rc => {
    const a = rc.db.prepare('SELECT * FROM agents WHERE key = ?').get(rc.params.key) as Record<string, unknown> | undefined;
    if (!a) throw new HttpError(404, 'Agent niet gevonden');
    const tasks = (rc.db.prepare('SELECT id, production_id, status, attempt, revision, summary, error, output, created_at, started_at, finished_at FROM tasks WHERE agent_key = ? ORDER BY id DESC LIMIT 30').all(rc.params.key) as Record<string, unknown>[])
      .map(t => ({ id: t.id, productionId: t.production_id, status: t.status, revision: t.revision, summary: t.summary, error: t.error, startedAt: t.started_at, finishedAt: t.finished_at, createdAt: t.created_at, result: parseJson(String(t.output ?? ''), null) }));
    sendJson(rc.res, 200, { ...agentJson(a), tasks });
  });

  // ---- productions ----------------------------------------------------------------------------------------------
  router.get('/admin/api/productions', rc => {
    const rows = rc.db.prepare('SELECT id, topic, status, stage, context, revision, source, created_at, updated_at, error FROM productions ORDER BY id DESC LIMIT 60').all() as Record<string, unknown>[];
    sendJson(rc.res, 200, rows.map(r => {
      const ctx = parseJson<ProductionContext>(String(r.context), {});
      return { id: r.id, topic: ctx.trend?.topic ?? r.topic ?? null, format: ctx.plan?.format ?? null, status: r.status, stage: r.stage, revision: r.revision, source: r.source, createdAt: r.created_at, updatedAt: r.updated_at, error: r.error };
    }));
  });
  router.get('/admin/api/productions/:id', rc => {
    const id = idParam(rc);
    const p = rc.db.prepare('SELECT * FROM productions WHERE id = ?').get(id) as Record<string, unknown> | undefined;
    if (!p) throw new HttpError(404, 'Productie niet gevonden');
    const ctx = parseJson<ProductionContext>(String(p.context), {});
    const tasks = (rc.db.prepare('SELECT id, agent_key, status, revision, summary, error, started_at, finished_at, created_at FROM tasks WHERE production_id = ? ORDER BY id').all(id) as Record<string, unknown>[])
      .map(t => ({ id: t.id, agent: t.agent_key, name: AGENTS.find(a => a.key === t.agent_key)?.name, status: t.status, revision: t.revision, summary: t.summary, error: t.error, startedAt: t.started_at, finishedAt: t.finished_at }));
    const videos = (rc.db.prepare('SELECT * FROM videos WHERE production_id = ? ORDER BY id').all(id) as unknown as VideoDb[]).map(videoJson);
    sendJson(rc.res, 200, {
      id, topic: ctx.trend?.topic ?? p.topic, status: p.status, stage: p.stage, revision: p.revision, feedback: p.feedback, error: p.error, createdAt: p.created_at,
      trend: ctx.trend, strategy: ctx.strategy, plan: ctx.plan, script: ctx.script, storyboard: ctx.storyboard, post: ctx.post, qc: ctx.qc, tasks, videos,
    });
  });
  router.post('/admin/api/productions', async rc => {
    const body = await rc.body();
    const running = one<{ n: number }>(rc.db, "SELECT COUNT(*) AS n FROM productions WHERE status = 'running'").n;
    if (running >= 5) throw new HttpError(429, 'Er lopen al 5 producties tegelijk');
    const topic = typeof body.topic === 'string' ? body.topic.trim().slice(0, 120) : '';
    sendJson(rc.res, 201, { id: startProduction(rc.db, { topic: topic || undefined, source: 'manual' }) });
  });
  router.post('/admin/api/productions/:id/cancel', rc => { sendJson(rc.res, 200, { cancelled: cancelProduction(rc.db, idParam(rc)) }); });

  // ---- approval -------------------------------------------------------------------------------------------------
  router.get('/admin/api/approvals', rc => {
    const scope = rc.url.searchParams.get('scope') ?? 'pending';
    let where = "status = 'pending_approval'";
    const params: (string | number)[] = [];
    if (scope === 'day') {
      const day = /^\d{4}-\d{2}-\d{2}$/.test(rc.url.searchParams.get('day') ?? '') ? rc.url.searchParams.get('day')! : new Date().toISOString().slice(0, 10);
      const start = new Date(`${day}T00:00:00`).getTime();
      where = "status != 'superseded' AND created_at >= ? AND created_at < ?"; params.push(start, start + 86_400_000);
    } else if (scope === 'decided') where = "status IN ('approved','rejected','changes_requested','published')";
    const rows = rc.db.prepare(`SELECT * FROM videos WHERE ${where} ORDER BY created_at DESC LIMIT 100`).all(...params) as unknown as VideoDb[];
    sendJson(rc.res, 200, rows.map(videoJson));
  });
  router.post('/admin/api/videos/:id/decision', async rc => {
    const id = idParam(rc);
    const b = await rc.body();
    const decision = String(b.decision) as Decision;
    if (!['approve', 'reject', 'changes'].includes(decision)) throw new HttpError(400, 'Onbekende beslissing');
    const scheduleAt = b.scheduleAt === undefined || b.scheduleAt === null ? undefined : Number(b.scheduleAt);
    if (scheduleAt !== undefined && (!Number.isFinite(scheduleAt) || scheduleAt < now() - 60_000)) throw new HttpError(400, 'Kies een moment in de toekomst');
    const r = await decide(rc.db, rc.cfg.dataDir, id, decision, String(b.note ?? ''), { scheduleAt, fromStage: typeof b.fromStage === 'string' ? b.fromStage : undefined });
    sendJson(rc.res, 200, { ok: true, ...r });
  });
  router.post('/admin/api/approvals/bulk', async rc => {
    const b = await rc.body();
    const ids = Array.isArray(b.ids) ? b.ids.map(Number).filter(n => Number.isInteger(n) && n > 0).slice(0, 50) : [];
    const decision = String(b.decision) as Decision;
    if (!ids.length) throw new HttpError(400, 'Kies minstens één video');
    if (decision !== 'approve' && decision !== 'reject') throw new HttpError(400, 'Bulk kan alleen goedkeuren of afwijzen');
    const results: { id: number; ok: boolean; error?: string }[] = [];
    for (const id of ids) {
      try { await decide(rc.db, rc.cfg.dataDir, id, decision, String(b.note ?? '')); results.push({ id, ok: true }); }
      catch (e) { results.push({ id, ok: false, error: e instanceof Error ? e.message : String(e) }); }
    }
    sendJson(rc.res, 200, { results });
  });

  // ---- video files (only for the logged-in admin; the path comes from the database, never from the URL) ---------
  const media = (col: 'file' | 'thumb' | 'srt', type: string) => (rc: RouteCtx): void => {
    const v = rc.db.prepare(`SELECT ${col} AS f FROM videos WHERE id = ?`).get(idParam(rc)) as { f: string | null } | undefined;
    if (!v?.f || v.f.includes('/') || v.f.includes('..')) { send(rc.res, 404, 'Niet gevonden'); return; }
    sendFile(rc.req, rc.res, join(rc.cfg.dataDir, 'videos', v.f), type, 'private, max-age=60');
  };
  router.get('/admin/api/videos/:id/file', media('file', 'video/mp4'));
  router.get('/admin/api/videos/:id/thumb', media('thumb', 'image/jpeg'));
  router.get('/admin/api/videos/:id/srt', media('srt', 'text/plain; charset=utf-8'));

  // ---- publications ---------------------------------------------------------------------------------------------
  router.get('/admin/api/publications', rc => {
    sendJson(rc.res, 200, (rc.db.prepare(`SELECT p.id, p.video_id, p.platform, p.status, p.scheduled_at, p.mode, p.privacy, p.error, p.published_at, v.title FROM publications p JOIN videos v ON v.id = p.video_id ORDER BY p.scheduled_at DESC LIMIT 60`).all() as Record<string, unknown>[])
      .map(p => ({ id: p.id, videoId: p.video_id, platform: p.platform, status: p.status, scheduledAt: p.scheduled_at, mode: p.mode, privacy: p.privacy, error: p.error, publishedAt: p.published_at, title: p.title })));
  });
  router.post('/admin/api/publications/:id/cancel', rc => {
    const r = rc.db.prepare("UPDATE publications SET status = 'cancelled' WHERE id = ? AND status = 'scheduled'").run(idParam(rc));
    if (!r.changes) throw new HttpError(409, 'Alleen geplande publicaties kunnen worden geannuleerd');
    logEvent(rc.db, `Geplande publicatie #${rc.params.id} geannuleerd`, { agent: 'publishing_manager', level: 'warn' });
    sendJson(rc.res, 200, { ok: true });
  });
  router.post('/admin/api/videos/:id/schedule', async rc => {
    const id = idParam(rc);
    const v = one<{ status: string } | undefined>(rc.db, 'SELECT status FROM videos WHERE id = ?', id);
    if (!v) throw new HttpError(404, 'Video niet gevonden');
    if (v.status !== 'approved') throw new HttpError(409, 'Alleen goedgekeurde video\'s kunnen gepland worden');
    if (one<{ n: number }>(rc.db, "SELECT COUNT(*) AS n FROM publications WHERE video_id = ? AND status IN ('scheduled','publishing','published','in_inbox')", id).n) throw new HttpError(409, 'Er is al een publicatie voor deze video');
    const b = await rc.body();
    const at = b.at === undefined ? nextSlot(rc.db) : Number(b.at);
    if (!Number.isFinite(at) || at < now() - 60_000) throw new HttpError(400, 'Kies een moment in de toekomst');
    sendJson(rc.res, 201, { id: createPublication(rc.db, id, at), scheduledAt: at });
  });

  // ---- activity log ---------------------------------------------------------------------------------------------
  const eventJson = (e: Record<string, unknown>): Record<string, unknown> => ({ id: e.id, ts: e.ts, level: e.level, agent: e.agent_key, production: e.production_id, message: e.message });
  router.get('/admin/api/events', rc => {
    const after = Number(rc.url.searchParams.get('after') ?? 0), limit = Math.min(200, Number(rc.url.searchParams.get('limit') ?? 60));
    const rows = after > 0
      ? rc.db.prepare('SELECT * FROM events WHERE id > ? ORDER BY id LIMIT ?').all(after, limit)
      : rc.db.prepare('SELECT * FROM (SELECT * FROM events ORDER BY id DESC LIMIT ?) ORDER BY id').all(limit);
    sendJson(rc.res, 200, (rows as Record<string, unknown>[]).map(eventJson));
  });

  let streams = 0;
  router.get('/admin/api/stream', rc => {
    if (streams >= 6) throw new HttpError(429, 'Te veel open streams');
    streams++;
    const { res, req, db } = rc;
    res.writeHead(200, { ...SECURITY_HEADERS, 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache, no-transform', Connection: 'keep-alive', 'X-Accel-Buffering': 'no' });
    let last = Number(req.headers['last-event-id'] ?? rc.url.searchParams.get('after') ?? -1);
    if (!(last >= 0)) {
      const rows = db.prepare('SELECT * FROM (SELECT * FROM events ORDER BY id DESC LIMIT 40) ORDER BY id').all() as Record<string, unknown>[];
      for (const e of rows) { res.write(`id: ${e.id}\nevent: log\ndata: ${JSON.stringify(eventJson(e))}\n\n`); last = Number(e.id); }
      if (last < 0) last = 0;
    }
    res.write('retry: 3000\n\n');
    let ticks = 0;
    const timer = setInterval(() => {
      if (!getSession(db, parseCookies(req.headers.cookie)[COOKIE])) { res.end(); return; }
      const rows = db.prepare('SELECT * FROM events WHERE id > ? ORDER BY id LIMIT 100').all(last) as Record<string, unknown>[];
      for (const e of rows) { res.write(`id: ${e.id}\nevent: log\ndata: ${JSON.stringify(eventJson(e))}\n\n`); last = Number(e.id); }
      if (!rows.length && ++ticks % 15 === 0) res.write(': ping\n\n');
    }, 1000);
    req.on('close', () => { clearInterval(timer); streams--; });
  });

  // ---- settings -------------------------------------------------------------------------------------------------
  router.get('/admin/api/settings', rc => {
    const { db } = rc;
    sendJson(rc.res, 200, {
      autopilot: autopilotSettings(db), posting: postingSettings(db),
      provider: getSetting<string>(db, 'provider', 'lokaal'),
      paidProvidersAllowed: rc.cfg.allowPaidProviders && !!rc.cfg.anthropicApiKey,
      trendFeeds: getSetting<string[]>(db, 'trendFeeds', []), trendKeywords: getSetting<string[]>(db, 'trendKeywords', []),
    });
  });
  router.put('/admin/api/settings', async rc => {
    const b = await rc.body();
    const { db } = rc;
    if (b.autopilot && typeof b.autopilot === 'object') {
      const a = b.autopilot as Record<string, unknown>;
      setSetting(db, 'autopilot', { enabled: !!a.enabled, perDay: int(a.perDay, 0, 10, 'Video\'s per dag'), maxPending: int(a.maxPending, 1, 30, 'Maximaal wachtend'), intervalMin: int(a.intervalMin, 5, 720, 'Tussentijd') });
      logEvent(db, `Autopilot ${a.enabled ? 'aangezet' : 'uitgezet'}`, { level: 'info' });
    }
    if (b.posting && typeof b.posting === 'object') {
      const p = b.posting as Record<string, unknown>;
      if (!['inbox', 'direct'].includes(String(p.mode))) throw new HttpError(400, 'Onbekende publicatiemodus');
      if (!['SELF_ONLY', 'MUTUAL_FOLLOW_FRIENDS', 'FOLLOWER_OF_CREATOR', 'PUBLIC_TO_EVERYONE'].includes(String(p.privacy))) throw new HttpError(400, 'Onbekend zichtbaarheidsniveau');
      setSetting(db, 'posting', { hour: int(p.hour, 0, 23, 'Uur'), minute: int(p.minute, 0, 59, 'Minuut'), maxPerDay: int(p.maxPerDay, 1, 3, 'Max per dag'), autoSchedule: !!p.autoSchedule, mode: p.mode, privacy: p.privacy });
    }
    if (typeof b.provider === 'string') {
      if (!['lokaal', 'claude'].includes(b.provider)) throw new HttpError(400, 'Onbekende provider');
      if (b.provider === 'claude' && !(rc.cfg.allowPaidProviders && rc.cfg.anthropicApiKey)) throw new HttpError(400, 'Betaalde providers staan uit: zet STUDIO_ALLOW_PAID_PROVIDERS en ANTHROPIC_API_KEY op de server');
      setSetting(db, 'provider', b.provider);
    }
    if (Array.isArray(b.trendFeeds)) {
      const feeds = b.trendFeeds.map(String).map(s => s.trim()).filter(Boolean).slice(0, 8);
      if (feeds.some(f => !/^https:\/\/[^\s]+$/.test(f))) throw new HttpError(400, 'Feeds moeten https-adressen zijn');
      setSetting(db, 'trendFeeds', feeds);
    }
    if (Array.isArray(b.trendKeywords)) setSetting(db, 'trendKeywords', b.trendKeywords.map(String).map(s => s.trim().slice(0, 40)).filter(Boolean).slice(0, 20));
    sendJson(rc.res, 200, { ok: true });
  });

  // ---- TikTok connection ----------------------------------------------------------------------------------------
  router.get('/admin/api/tiktok/status', rc => { sendJson(rc.res, 200, new TikTok(cfg, rc.db).status()); });
  router.post('/admin/api/tiktok/connect', rc => {
    const tt = new TikTok(cfg, rc.db);
    if (!tt.appConfigured()) throw new HttpError(409, 'Stel eerst TIKTOK_CLIENT_KEY en TIKTOK_CLIENT_SECRET in op de server (zie docs/studio.md)');
    sendJson(rc.res, 200, { url: tt.authUrl() });
  });
  // TikTok sends the browser back here from another site, so the SameSite=Strict session cookie is not included.
  // The one-time `state` created when the logged-in owner pressed "Koppelen" is what authorises this request.
  router.get('/admin/api/tiktok/callback', async rc => {
    const code = rc.url.searchParams.get('code') ?? '', state = rc.url.searchParams.get('state') ?? '';
    try {
      if (!code || !state) throw new Error('Geen code ontvangen');
      await new TikTok(cfg, rc.db).exchangeCode(code, state);
      logEvent(rc.db, 'TikTok-account gekoppeld', { agent: 'publishing_manager', level: 'ok' });
      send(rc.res, 302, '', { Location: '/admin' });
    } catch (e) {
      logEvent(rc.db, `TikTok koppelen mislukt: ${e instanceof Error ? e.message : e}`, { agent: 'publishing_manager', level: 'error' });
      send(rc.res, 400, 'Koppelen mislukt. Ga terug naar /admin en probeer het opnieuw.', { 'Content-Type': 'text/plain; charset=utf-8' });
    }
  }, { auth: false });
}
