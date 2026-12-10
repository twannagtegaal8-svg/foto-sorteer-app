import type { PlanEntry } from '../types';
import { bareCategory, folderOrder } from '../ui/edits';

export interface DuelSource {
  key: string; title: string; group: 'alles' | 'jaar' | 'map'; ids: string[];
  /** What finishes the sentence "6 foto’s …"; empty for everything. */
  about: string;
}

/**
 * What a duel can be about besides one folder: everything, a year, or one subject across the years. Only groups with enough
 * photos, and never a second group that is exactly "everything".
 */
export function duelSources(entries: readonly PlanEntry[], isPhoto: (id: string) => boolean, min = 4): DuelSource[] {
  const photos = entries.filter((e) => isPhoto(e.itemId));
  if (photos.length < min) return [];
  const years = new Map<number, string[]>();
  const folders = new Map<string, string[]>();
  const add = <K>(map: Map<K, string[]>, key: K, id: string) => { (map.get(key) ?? map.set(key, []).get(key)!).push(id); };
  for (const e of photos) {
    add(years, Number(e.dirs[0].match(/\d{4}/)?.[0] ?? 0), e.itemId);
    add(folders, bareCategory(e.dirs[1]), e.itemId);
  }
  const worth = (ids: string[]) => ids.length >= min && ids.length < photos.length;
  return [
    { key: 'alles', title: 'Alle foto’s', about: '', group: 'alles' as const, ids: photos.map((e) => e.itemId) },
    ...[...years].sort(([a], [b]) => b - a).filter(([, ids]) => worth(ids))
      .map(([year, ids]) => ({ key: `jaar:${year}`, title: year ? `Foto’s uit ${year}` : 'Foto’s zonder jaar', about: year ? `uit ${year}` : 'zonder jaar', group: 'jaar' as const, ids })),
    ...[...folders].sort(([a], [b]) => folderOrder(a, b)).filter(([, ids]) => worth(ids))
      .map(([name, ids]) => ({ key: `map:${name}`, title: name, about: `in ${name}`, group: 'map' as const, ids })),
  ];
}
