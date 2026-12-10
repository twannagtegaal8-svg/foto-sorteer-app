import { LEARNED_SUGGEST, similarityTo } from '../ai/content';
import { discoverGroups } from '../ai/similar';
import { bareCategory } from './edits';
import { app, onDiscard } from './store';

/** Folders Mapjesmaker makes from people and trips, not from what a photo looks like: nothing to learn there. */
const SPECIAL = new Set(['Familie', 'Vrienden', 'Ik', 'Overig']);

const tripNames = () => new Set(app.result?.trips.map((t) => t.label) ?? []);
export const isLearnable = (name: string) => !!name.trim() && !SPECIAL.has(name) && !tripNames().has(name);

export interface Suggestion { category: string; ids: string[] }

/**
 * The person put these photos in `category`: remember what they look like (saved on this device) and look for other
 * photos in this batch that resemble them. Returns those look-alikes, which the person can accept or ignore.
 */
export async function learnFrom(ids: string[], category: string): Promise<Suggestion | null> {
  if (!isLearnable(category) || !app.result) return null;
  const taught = ids.map((id) => app.result!.embeddings.get(id)).filter((e): e is number[] => !!e);
  if (!taught.length) { await app.memory.addCategory(category); return null; }
  await app.memory.addExamples(category, taught);

  const skip = new Set(ids);
  const trips = tripNames();
  const found: { id: string; s: number }[] = [];
  for (const e of app.entries) {
    const here = bareCategory(e.dirs[1]);
    if (skip.has(e.itemId) || here === category || app.moves.has(e.itemId)) continue;
    if (SPECIAL.has(here) && here !== 'Overig') continue; // people and trips keep priority
    if (trips.has(here)) continue;
    const emb = app.result.embeddings.get(e.itemId);
    const s = emb ? similarityTo(emb, taught) : -1;
    if (s >= LEARNED_SUGGEST) found.push({ id: e.itemId, s });
  }
  return { category, ids: found.sort((a, b) => b.s - a.s).slice(0, 300).map((f) => f.id) };
}

/** Grouping a big Overig folder takes a while and the folder view asks on every redraw, so the answer is kept. */
let kept: { from: Map<string, number[]>; ids: string; groups: string[][] } | null = null;
onDiscard(() => { kept = null; });

/** Photos in Overig that look alike and might deserve a folder of their own (largest group first). */
export function findDiscoveries(): string[][] {
  if (!app.result) return [];
  const { embeddings } = app.result;
  const ids = app.entries.filter((e) => bareCategory(e.dirs[1]) === 'Overig' && !app.moves.has(e.itemId)).map((e) => e.itemId);
  const key = ids.join();
  if (kept?.from !== embeddings || kept.ids !== key) kept = { from: embeddings, ids: key, groups: discoverGroups(ids, embeddings) };
  return kept.groups;
}
