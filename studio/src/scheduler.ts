import type { Env } from './agents.ts';
import { getSetting, logEvent, now, type Db } from './db.ts';
import { startProduction } from './orchestrator.ts';
import { enqueue } from './queue.ts';
import { TikTok } from './tiktok.ts';

export interface AutopilotSettings { enabled: boolean; perDay: number; maxPending: number; intervalMin: number }
export const DEFAULT_AUTOPILOT: AutopilotSettings = { enabled: false, perDay: 3, maxPending: 10, intervalMin: 20 };
export const autopilotSettings = (db: Db): AutopilotSettings => ({ ...DEFAULT_AUTOPILOT, ...getSetting<Partial<AutopilotSettings>>(db, 'autopilot', {}) });

/** A post that was due longer ago than this (the PC was off or asleep) is not published late. It becomes "missed" and the owner schedules it again. */
export const MISSED_AFTER_MS = 2 * 60 * 60 * 1000;
/** A post stuck in "publishing" for longer than this with no running job is marked failed instead of being retried, so it can never be posted twice. */
export const STUCK_PUBLISHING_MS = 60 * 60 * 1000;

const dayStart = (at: number): number => { const d = new Date(at); d.setHours(0, 0, 0, 0); return d.getTime(); };

/** Called by the worker every few seconds: autopilot, due publications, periodic analytics. */
export function schedulerTick(env: Env, at = now()): { started?: number; queuedPublications: number } {
  const { db } = env;
  let started: number | undefined;
  const ap = autopilotSettings(db);
  if (ap.enabled) {
    const today = (db.prepare("SELECT COUNT(*) AS n FROM productions WHERE source = 'autopilot' AND created_at >= ?").get(dayStart(at)) as { n: number }).n;
    const active = (db.prepare("SELECT COUNT(*) AS n FROM productions WHERE status = 'running'").get() as { n: number }).n;
    const pending = (db.prepare("SELECT COUNT(*) AS n FROM videos WHERE status = 'pending_approval'").get() as { n: number }).n;
    const last = (db.prepare("SELECT MAX(created_at) AS t FROM productions WHERE source = 'autopilot'").get() as { t: number | null }).t ?? 0;
    if (today < ap.perDay && active === 0 && pending < ap.maxPending && at - last >= ap.intervalMin * 60_000) {
      started = startProduction(db, { source: 'autopilot' });
    }
  }
  const missed = db.prepare("UPDATE publications SET status = 'missed', error = 'Gemist: de studio draaide niet op het geplande moment. Plan de video opnieuw in.' WHERE status = 'scheduled' AND scheduled_at < ?").run(at - MISSED_AFTER_MS);
  if (missed.changes) logEvent(db, `${missed.changes} geplande publicatie(s) gemist doordat de studio niet draaide; ze zijn niet alsnog gepost. Plan ze opnieuw in.`, { agent: 'publishing_manager', level: 'warn' });
  const stuck = db.prepare(`UPDATE publications SET status = 'failed', error = 'Onderbroken tijdens het posten. Controleer in TikTok of de video er staat voordat je opnieuw inplant.'
    WHERE status = 'publishing' AND scheduled_at < ? AND NOT EXISTS (
      SELECT 1 FROM jobs j WHERE j.type = 'publish' AND j.status IN ('queued','running') AND json_extract(j.payload, '$.publicationId') = publications.id)`).run(at - STUCK_PUBLISHING_MS);
  if (stuck.changes) logEvent(db, `${stuck.changes} publicatie(s) bleven hangen tijdens het posten en zijn als mislukt gemarkeerd; controleer TikTok voordat je opnieuw inplant.`, { agent: 'publishing_manager', level: 'warn' });
  let queued = 0;
  const due = db.prepare("SELECT id FROM publications WHERE status = 'scheduled' AND scheduled_at <= ?").all(at) as { id: number }[];
  if (due.length) {
    const tt = new TikTok(env.cfg, db);
    if (tt.ready()) {
      for (const p of due) if (enqueue(db, 'publish', { publicationId: p.id }, { maxAttempts: 3, uniqueKey: `pub-${p.id}-${Math.floor(at / 600_000)}` })) queued++;
    } else {
      const waiting = db.prepare("UPDATE publications SET error = 'Wacht op TikTok-koppeling' WHERE status = 'scheduled' AND scheduled_at <= ? AND error IS NULL").run(at);
      if (waiting.changes) logEvent(db, `${waiting.changes} geplande publicatie(s) wachten tot TikTok is gekoppeld`, { agent: 'publishing_manager', level: 'warn' });
    }
  }
  enqueue(db, 'analytics', {}, { uniqueKey: `analytics-${Math.floor(at / (6 * 3600_000))}` });
  return { started, queuedPublications: queued };
}
