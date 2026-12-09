import { sanitizeName, uniqueName } from '../plan/names';
import type { MediaItem, PlanEntry } from '../types';

interface Found { items: MediaItem[]; faceGroups: { itemIds: string[]; known: { id: string } | null }[] }

const time = (i: MediaItem) => i.takenAt?.getTime() ?? Infinity;

/** Every file a person is in (from all the face groups that turned out to be them), oldest first, undated ones last. */
export function itemsOfPerson(result: Found, personId: string, removed: ReadonlySet<string> = new Set()): MediaItem[] {
  const ids = new Set<string>();
  for (const g of result.faceGroups) if (g.known?.id === personId) g.itemIds.forEach((id) => ids.add(id));
  const order = new Map(result.items.map((i, n) => [i.id, n]));
  return result.items.filter((i) => ids.has(i.id) && !removed.has(i.id))
    .sort((a, b) => (time(a) === time(b) ? order.get(a.id)! - order.get(b.id)! : time(a) < time(b) ? -1 : 1));
}

/** The files (already oldest first) grouped per year; files without a date come last. */
export function byYear(items: MediaItem[]): { year: number | null; items: MediaItem[] }[] {
  const out: { year: number | null; items: MediaItem[] }[] = [];
  for (const i of items) {
    const year = i.takenAt?.getFullYear() ?? null;
    const last = out.at(-1);
    if (last && last.year === year) last.items.push(i); else out.push({ year, items: [i] });
  }
  return out;
}

/** "2019", "2019 tot 2024", or nothing when no file has a date. */
export function yearsLabel(items: MediaItem[]): string {
  const years = items.flatMap((i) => (i.takenAt ? [i.takenAt.getFullYear()] : []));
  if (!years.length) return '';
  const [from, to] = [Math.min(...years), Math.max(...years)];
  return from === to ? String(from) : `${from} tot ${to}`;
}

/** Where each file of a person goes in their own zip: one folder with the person's name, a folder per year inside. */
export function personEntries(items: MediaItem[], personName: string): PlanEntry[] {
  const top = sanitizeName(personName);
  const taken = new Map<string, Set<string>>();
  return items.map((i) => {
    const year = i.takenAt ? String(i.takenAt.getFullYear()) : 'Zonder datum';
    const names = taken.get(year) ?? taken.set(year, new Set()).get(year)!;
    const dot = i.name.lastIndexOf('.');
    const base = dot > 0 ? i.name.slice(0, dot) : i.name;
    const ext = dot > 0 ? i.name.slice(dot).replace(/[^A-Za-z0-9.]/g, '').slice(0, 10) : '';
    return { itemId: i.id, dirs: [top, year] as [string, string], fileName: uniqueName(sanitizeName(base) + ext, names) };
  });
}
