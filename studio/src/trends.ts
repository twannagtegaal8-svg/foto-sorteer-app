import { TOPICS, topicById } from './content.ts';
import { rng } from './rng.ts';
import { getSetting, parseJson, now, type Db } from './db.ts';
import type { Insights, ProductionContext, Trend, TrendCandidate } from './types.ts';

export interface Signal { text: string; source: string }

/** Pulls headlines from the RSS/Atom feeds the owner configured. No feeds are configured by default, so nothing leaves the machine unasked. */
export async function collectSignals(db: Db, fetchFn: typeof fetch = fetch): Promise<Signal[]> {
  const feeds = getSetting<string[]>(db, 'trendFeeds', []);
  const manual = getSetting<string[]>(db, 'trendKeywords', []);
  const out: Signal[] = manual.map(text => ({ text, source: 'handmatig' }));
  for (const url of feeds.slice(0, 8)) {
    try {
      if (!/^https:\/\//.test(url)) continue;
      const res = await fetchFn(url, { signal: AbortSignal.timeout(8000), headers: { 'User-Agent': 'MapjesmakerStudio/0.1' } });
      if (!res.ok) continue;
      const xml = (await res.text()).slice(0, 400_000);
      for (const m of xml.matchAll(/<title[^>]*>(?:<!\[CDATA\[)?([^<\]]{3,200})/g)) out.push({ text: m[1].trim(), source: new URL(url).hostname });
    } catch { /* a dead feed must never stop the research */ }
  }
  return out;
}

export function rankTopics(opts: { at?: number; seed: number; insights: Insights; signals: Signal[]; recent: { topicId: string; at: number }[]; avoid?: string[]; wanted?: string }): Trend {
  const at = opts.at ?? now();
  const month = new Date(at).getMonth() + 1;
  const r = rng(opts.seed);
  const text = opts.signals.map(s => s.text.toLowerCase());
  const used = new Set<string>();
  const wanted = (opts.wanted ?? '').toLowerCase().trim();
  const scored: TrendCandidate[] = TOPICS.map(t => {
    let score = 1;
    const reasons: string[] = [];
    if (t.months?.includes(month)) { score += 0.8; reasons.push('past bij dit seizoen'); }
    const hits = t.keywords.filter(k => text.some(x => x.includes(k)));
    if (hits.length) { score += Math.min(1, hits.length * 0.35); reasons.push(`signalen: ${hits.slice(0, 3).join(', ')}`); hits.forEach(h => used.add(opts.signals.find(s => s.text.toLowerCase().includes(h))?.source ?? 'signaal')); }
    const recentUses = opts.recent.filter(x => x.topicId === t.id && at - x.at < 10 * 24 * 3600_000).length;
    if (recentUses) { score -= 0.35 * recentUses; reasons.push('kortgeleden gemaakt'); }
    const w = opts.insights.topicWeights[t.id];
    if (w !== undefined && w !== 1) { score *= w; reasons.push(w > 1 ? 'eerder goedgekeurd' : 'eerder afgewezen of aangepast'); }
    if (opts.avoid?.includes(t.id)) { score *= 0.1; reasons.push('zojuist overgeslagen'); }
    if (wanted && (t.title.toLowerCase().includes(wanted) || t.keywords.some(k => wanted.includes(k) || k.includes(wanted)) || wanted.includes(t.id))) { score += 5; reasons.push('gevraagd onderwerp'); }
    score += r.next() * 0.25;
    return { topicId: t.id, topic: t.title, score: Math.round(score * 100) / 100, reasons };
  }).sort((a, b) => b.score - a.score);
  const top = scored[0];
  return { topicId: top.topicId, topic: top.topic, score: top.score, reasons: top.reasons, sources: ['kennisbank', ...used], candidates: scored.slice(0, 5) };
}

export function recentTopics(db: Db, days = 14, at = now()): { topicId: string; at: number }[] {
  const rows = db.prepare('SELECT context, created_at FROM productions WHERE created_at > ?').all(at - days * 24 * 3600_000) as { context: string; created_at: number }[];
  return rows.flatMap(r => { const id = parseJson<ProductionContext>(r.context, {}).trend?.topicId; return id ? [{ topicId: id, at: r.created_at }] : []; });
}

export { topicById };
