import { getSetting, parseJson, setSetting, now, type Db } from './db.ts';
import type { Insights, ProductionContext } from './types.ts';

export const EMPTY_INSIGHTS: Insights = { topicWeights: {}, formatWeights: {}, approved: 0, rejected: 0, changes: 0, note: '' };

/**
 * Learns from the owner's own decisions: topics and formats that were approved get picked more often,
 * the ones that were rejected or sent back less often. (Real view counts are added once a platform is connected.)
 */
export function computeInsights(db: Db, at = now()): Insights {
  const since = at - 60 * 24 * 3600_000;
  const rows = db.prepare(`SELECT v.status, p.context FROM videos v JOIN productions p ON p.id = v.production_id
    WHERE v.created_at > ? AND v.status IN ('approved','published','rejected','changes_requested')`).all(since) as { status: string; context: string }[];
  const topic: Record<string, number> = {}, format: Record<string, number> = {};
  let approved = 0, rejected = 0, changes = 0;
  for (const r of rows) {
    const ctx = parseJson<ProductionContext>(r.context, {});
    const delta = r.status === 'rejected' ? -1 : r.status === 'changes_requested' ? -0.5 : 1;
    if (delta > 0) approved++; else if (r.status === 'rejected') rejected++; else changes++;
    const tid = ctx.trend?.topicId, fmt = ctx.plan?.format;
    if (tid) topic[tid] = (topic[tid] ?? 0) + delta;
    if (fmt) format[fmt] = (format[fmt] ?? 0) + delta;
  }
  const weight = (x: number): number => Math.round(Math.max(0.4, Math.min(1.8, 1 + x * 0.15)) * 100) / 100;
  const topicWeights = Object.fromEntries(Object.entries(topic).map(([k, v]) => [k, weight(v)]));
  const formatWeights = Object.fromEntries(Object.entries(format).map(([k, v]) => [k, weight(v)]));
  const best = Object.entries(topicWeights).sort((a, b) => b[1] - a[1])[0];
  const note = rows.length ? `${approved} goedgekeurd, ${rejected} afgewezen, ${changes} met aanpassingsverzoek${best && best[1] > 1 ? `; "${best[0]}" doet het het best` : ''}` : '';
  return { topicWeights, formatWeights, approved, rejected, changes, note };
}

export function loadInsights(db: Db): Insights { return getSetting<Insights>(db, 'insights', EMPTY_INSIGHTS); }
export function saveInsights(db: Db, i: Insights): void { setSetting(db, 'insights', i); }
