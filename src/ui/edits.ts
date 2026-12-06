import { LABELS } from '../ai/labels';
import type { PlanEntry } from '../types';
import { sanitizeName, uniqueName } from '../plan/names';

const PREFIX = /^(Foto's|Video's) /;
const prefixOf = (dir: string) => dir.match(PREFIX)![1];
export const bareCategory = (dir: string) => dir.replace(PREFIX, '');

/** Re-assign unique file names per target folder after edits. */
function dedupe(entries: PlanEntry[]): PlanEntry[] {
  const taken = new Map<string, Set<string>>();
  return entries.map((e) => {
    const key = e.dirs.join('/').toLowerCase();
    const set = taken.get(key) ?? taken.set(key, new Set()).get(key)!;
    return { ...e, fileName: uniqueName(e.fileName, set) };
  });
}

export function renameCategory(entries: PlanEntry[], oldName: string, newName: string): PlanEntry[] {
  const safe = sanitizeName(newName);
  return dedupe(entries.map((e) =>
    bareCategory(e.dirs[1]) === oldName ? { ...e, dirs: [e.dirs[0], `${prefixOf(e.dirs[1])} ${safe}`] as [string, string] } : e));
}

/** Several moves at once: item id -> new folder name. */
export function moveMany(entries: PlanEntry[], moves: ReadonlyMap<string, string>): PlanEntry[] {
  if (!moves.size) return entries;
  return dedupe(entries.map((e) => {
    const to = moves.get(e.itemId);
    return to === undefined ? e : { ...e, dirs: [e.dirs[0], `${prefixOf(e.dirs[1])} ${sanitizeName(to)}`] as [string, string] };
  }));
}

export function moveEntry(entries: PlanEntry[], itemId: string, category: string): PlanEntry[] {
  const safe = sanitizeName(category);
  return dedupe(entries.map((e) =>
    e.itemId === itemId ? { ...e, dirs: [e.dirs[0], `${prefixOf(e.dirs[1])} ${safe}`] as [string, string] } : e));
}

/** Folders Mapjesmaker makes besides the subject labels. */
const SPECIAL_FOLDERS = ['Familie', 'Vrienden', 'Ik', 'Overig'];

/** Every folder name offered when moving a photo: all that Mapjesmaker knows, plus whatever exists in this batch (trips, own names). */
export function categoryOptions(entries: PlanEntry[], learned: string[] = []): string[] {
  const all = new Set([...SPECIAL_FOLDERS, ...LABELS.map((l) => l.nl), ...learned, ...entries.map((e) => bareCategory(e.dirs[1]))]);
  return [...all].sort((a, b) => a.localeCompare(b, 'nl'));
}

/** Folder order in lists: alphabetical, with the catch-all Overig last so what still needs a look sits at the bottom. */
export function folderOrder(a: string, b: string): number {
  const last = (x: string) => (/^(Foto's|Video's) Overig$/.test(x) || x === 'Overig' ? 1 : 0);
  return last(a) - last(b) || a.localeCompare(b, 'nl');
}

/** Everything between two items in a list, both included, whichever comes first (for shift-click selection). */
export function rangeIds(ids: readonly string[], a: string, b: string): string[] {
  const i = ids.indexOf(a), j = ids.indexOf(b);
  if (i < 0 || j < 0) return [b].filter((x) => ids.includes(x));
  return ids.slice(Math.min(i, j), Math.max(i, j) + 1);
}

/** Oldest first, files without a date last, ties by name: the order photos were taken in. */
export function byTaken<T extends { fileName: string; takenAt: Date | null }>(list: readonly T[]): T[] {
  return [...list].sort((x, y) =>
    (x.takenAt && y.takenAt ? x.takenAt.getTime() - y.takenAt.getTime() : x.takenAt ? -1 : y.takenAt ? 1 : 0) ||
    x.fileName.localeCompare(y.fileName, 'nl', { numeric: true }));
}
