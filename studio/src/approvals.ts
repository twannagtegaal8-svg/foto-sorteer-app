import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { getSetting, logEvent, now, tx, type Db } from './db.ts';
import { HttpError } from './http.ts';
import { sha256File } from './media.ts';
import { PIPELINE, type Stage } from './agents.ts';
import { enqueueStage } from './orchestrator.ts';
import { readFeedback } from './providers/local.ts';
import { enqueue } from './queue.ts';
import type { ProductionContext } from './types.ts';
import { parseJson } from './db.ts';

export type Decision = 'approve' | 'reject' | 'changes';
interface VideoRow { id: number; production_id: number; file: string; sha256: string; status: string; title: string | null }

export interface PostingSettings { hour: number; minute: number; maxPerDay: number; autoSchedule: boolean; mode: 'inbox' | 'direct'; privacy: string }
export const DEFAULT_POSTING: PostingSettings = { hour: 18, minute: 0, maxPerDay: 1, autoSchedule: true, mode: 'inbox', privacy: 'SELF_ONLY' };
export const postingSettings = (db: Db): PostingSettings => ({ ...DEFAULT_POSTING, ...getSetting<Partial<PostingSettings>>(db, 'posting', {}) });

/** The next free posting moment: the configured time of day, never more than `maxPerDay` per local day. */
export function nextSlot(db: Db, at = now()): number {
  const s = postingSettings(db);
  const taken = (db.prepare("SELECT scheduled_at FROM publications WHERE platform = 'tiktok' AND status IN ('scheduled','publishing','published','in_inbox')").all() as { scheduled_at: number }[]).map(r => r.scheduled_at);
  for (let d = 0; d < 60; d++) {
    const day = new Date(at); day.setDate(day.getDate() + d); day.setHours(s.hour, s.minute, 0, 0);
    const start = new Date(day); start.setHours(0, 0, 0, 0);
    const end = start.getTime() + 24 * 3600_000;
    const used = taken.filter(t => t >= start.getTime() && t < end).length;
    if (day.getTime() > at && used < s.maxPerDay) return day.getTime();
  }
  return at + 24 * 3600_000;
}

export function createPublication(db: Db, videoId: number, at: number): number {
  const s = postingSettings(db);
  return Number(db.prepare("INSERT INTO publications (video_id, platform, status, scheduled_at, mode, privacy, created_at) VALUES (?, 'tiktok', 'scheduled', ?, ?, ?, ?)")
    .run(videoId, at, s.mode, s.privacy, now()).lastInsertRowid);
}

/**
 * The owner's decision on one video. Approving checks that the file on disk is exactly the file that was shown,
 * writes an append-only approval record, and only then does the database allow the video to become 'approved'.
 */
/**
 * Bij welke fase de productie opnieuw begint als jij aanpassingen vraagt. Lengte en formaat staan in het plan, de toon in de strategie,
 * het onderwerp in het trendonderzoek; alleen daarvoor het script herschrijven zou dus niets veranderen. Een expliciet gekozen fase
 * geldt, behalve bij een ander onderwerp (dat kan alleen bij het begin).
 */
export function stageForChanges(note: string, explicit?: string): Stage {
  const fb = readFeedback(note);
  if (fb.otherTopic) return 'trend_researcher';
  if ((PIPELINE as readonly string[]).includes(explicit ?? '')) return explicit as Stage;
  if (fb.tone) return 'marketing_strategist';
  if (fb.shorter || fb.longer || fb.otherFormat) return 'content_planner';
  return 'scriptwriter';
}

export async function decide(db: Db, dataDir: string, videoId: number, decision: Decision, note: string, opts: { scheduleAt?: number; fromStage?: string } = {}): Promise<{ publicationId?: number; scheduledAt?: number }> {
  const v = db.prepare('SELECT id, production_id, file, sha256, status, title FROM videos WHERE id = ?').get(videoId) as VideoRow | undefined;
  if (!v) throw new HttpError(404, 'Video niet gevonden');
  if (v.status !== 'pending_approval') throw new HttpError(409, 'Over deze video is al beslist of hij is vervangen');
  if (decision === 'changes' && !note.trim()) throw new HttpError(400, 'Beschrijf wat er anders moet');
  if (decision === 'approve') {
    const file = join(dataDir, 'videos', v.file);
    if (!existsSync(file)) throw new HttpError(409, 'Het videobestand ontbreekt');
    if (await sha256File(file) !== v.sha256) throw new HttpError(409, 'Het videobestand is gewijzigd na het maken; goedkeuren geweigerd');
  }
  const title = v.title ?? `video #${v.id}`;
  return tx(db, () => {
    const cur = db.prepare('SELECT status FROM videos WHERE id = ?').get(videoId) as { status: string };
    if (cur.status !== 'pending_approval') throw new HttpError(409, 'Over deze video is al beslist');
    const t = now();
    db.prepare('INSERT INTO approvals (video_id, decision, note, sha256, ts) VALUES (?, ?, ?, ?, ?)').run(videoId, decision, note.slice(0, 1000) || null, v.sha256, t);
    if (decision === 'approve') {
      db.prepare("UPDATE videos SET status = 'approved', decided_at = ?, decision_note = ? WHERE id = ?").run(t, note.slice(0, 1000) || null, videoId);
      db.prepare("UPDATE productions SET status = 'done', stage = 'goedgekeurd', updated_at = ? WHERE id = ?").run(t, v.production_id);
      const s = postingSettings(db);
      let publicationId: number | undefined, scheduledAt: number | undefined;
      if (s.autoSchedule || opts.scheduleAt) {
        scheduledAt = opts.scheduleAt ?? nextSlot(db);
        publicationId = createPublication(db, videoId, scheduledAt);
      }
      logEvent(db, `Jij keurde "${title}" goed${scheduledAt ? `; publicatie gepland voor ${new Date(scheduledAt).toLocaleString('nl-NL')}` : ''}`, { agent: 'publishing_manager', production: v.production_id, level: 'ok' });
      enqueue(db, 'analytics', {}, { uniqueKey: `analytics-${Math.floor(t / 60_000)}` });
      return { publicationId, scheduledAt };
    }
    if (decision === 'reject') {
      db.prepare("UPDATE videos SET status = 'rejected', decided_at = ?, decision_note = ? WHERE id = ?").run(t, note.slice(0, 1000) || null, videoId);
      db.prepare("UPDATE productions SET status = 'rejected', stage = 'afgewezen', updated_at = ? WHERE id = ?").run(t, v.production_id);
      logEvent(db, `Jij wees "${title}" af${note ? `: ${note.slice(0, 80)}` : ''}`, { production: v.production_id, level: 'warn' });
      enqueue(db, 'analytics', {}, { uniqueKey: `analytics-${Math.floor(t / 60_000)}` });
      return {};
    }
    // changes requested: the same production runs again from the stage that fits the request
    db.prepare("UPDATE videos SET status = 'changes_requested', decided_at = ?, decision_note = ? WHERE id = ?").run(t, note.slice(0, 1000), videoId);
    const prod = db.prepare('SELECT context FROM productions WHERE id = ?').get(v.production_id) as { context: string };
    const ctx = parseJson<ProductionContext>(prod.context, {});
    const fb = readFeedback(note);
    const from = stageForChanges(note, opts.fromStage);
    if (fb.otherTopic) ctx.avoidTopics = [...(ctx.avoidTopics ?? []), ...(ctx.trend ? [ctx.trend.topicId] : [])];
    db.prepare("UPDATE productions SET status = 'running', revision = revision + 1, feedback = ?, context = ?, updated_at = ? WHERE id = ?").run(note.slice(0, 1000), JSON.stringify(ctx), t, v.production_id);
    logEvent(db, `Jij vroeg aanpassingen voor "${title}": ${note.slice(0, 100)}`, { production: v.production_id, level: 'warn' });
    enqueueStage(db, v.production_id, from);
    return {};
  });
}
