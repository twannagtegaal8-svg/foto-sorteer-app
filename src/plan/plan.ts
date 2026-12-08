import { groupOf } from '../ai/labels';
import { SCREENSHOT_LABEL } from '../pipeline/screenshots';
import type { PlanEntry, PlanInput } from '../types';
import { sanitizeName, uniqueName } from './names';

/** Folders per year and kind of file (photo or video) that Mapjesmaker aims to stay under. */
const MAX_FOLDERS = 10;
/** A subject needs this many photos in a year to get its own folder; the fewer photos in total, the lower the bar. */
const minFor = (total: number) => (total <= 6 ? 2 : total <= 20 ? 3 : total <= 60 ? 4 : 6);
/** A broad group folder with just one photo in it is not worth a folder: that photo goes to Overig. */
const MIN_GROUP = 2;
const TINY = 6;

const yearOf = (i: PlanInput) => (i.item.takenAt ? String(i.item.takenAt.getFullYear()) : 'Onbekend jaar');
/** A trip or a family/friend/me relation decides the folder. "nee" (not family) means the photo is sorted by subject like any other. */
const hasOwnFolder = (i: PlanInput) => !i.tripLabel && (!i.relation || i.relation === 'nee');
/** Names Mapjesmaker or the person chose themselves, which never get merged away. */
const fixedName = (label: string) => label === SCREENSHOT_LABEL || !groupOf(label);

function category(i: PlanInput, folderOf: Map<string, string> | undefined): string {
  if (i.tripLabel) return i.tripLabel;
  if (i.relation === 'familie') return 'Familie';
  if (i.relation === 'vriend') return 'Vrienden';
  if (i.relation === 'ik') return 'Ik';
  if (!i.contentLabel) return 'Overig';
  return folderOf?.get(i.contentLabel) ?? i.contentLabel;
}

/**
 * Decide, for one year of photos (or videos), which subject gets its own folder. Small subjects join their broader group
 * (Katten + Vogels -> Dieren), lonely groups go to Overig, and the folder count is kept under MAX_FOLDERS.
 */
function foldersFor(counts: Map<string, number>, total: number, keep: (label: string) => boolean): Map<string, string> {
  const folderOf = new Map<string, string>([...counts.keys()].map((l) => [l, l]));
  const movable = (l: string) => !fixedName(l) && !keep(l);
  const min = minFor(total);
  for (const [l, n] of counts) if (movable(l) && n < min) folderOf.set(l, groupOf(l)!);

  const sizes = () => {
    const m = new Map<string, number>();
    for (const [l, f] of folderOf) m.set(f, (m.get(f) ?? 0) + counts.get(l)!);
    return m;
  };
  const isGroup = (f: string) => ![...counts.keys()].includes(f);
  if (total > TINY) {
    const sz = sizes();
    for (const [l, f] of folderOf) if (f !== l && isGroup(f) && sz.get(f)! < MIN_GROUP) folderOf.set(l, 'Overig');
  }
  // Still too many folders: fold the smallest ones into their group, and lonely groups into Overig.
  for (let guard = 0; guard < 200; guard++) {
    const sz = sizes();
    if (sz.size <= MAX_FOLDERS) break;
    const candidates = [...sz].filter(([f]) => f !== 'Overig' && [...folderOf].some(([l, g]) => g === f && movable(l)))
      .sort((a, b) => a[1] - b[1]);
    const smallest = candidates[0];
    if (!smallest) break;
    for (const [l, f] of folderOf) {
      if (f !== smallest[0] || !movable(l)) continue;
      const group = groupOf(l)!;
      folderOf.set(l, f === l && group !== l ? group : 'Overig');
    }
  }
  return folderOf;
}

export function buildPlan(inputs: PlanInput[], opts: { known?: ReadonlySet<string> } = {}): PlanEntry[] {
  const prefix = { photo: "Foto's", video: "Video's" } as const;
  const bucket = (i: PlanInput) => `${i.item.kind}|${yearOf(i)}`;
  const totals = new Map<string, number>();
  const perLabel = new Map<string, Map<string, number>>();
  for (const i of inputs) {
    const b = bucket(i);
    totals.set(b, (totals.get(b) ?? 0) + 1);
    if (hasOwnFolder(i) && i.contentLabel) {
      const m = perLabel.get(b) ?? perLabel.set(b, new Map()).get(b)!;
      m.set(i.contentLabel, (m.get(i.contentLabel) ?? 0) + 1);
    }
  }
  const plans = new Map<string, Map<string, string>>();
  for (const [b, counts] of perLabel) {
    const [kind, year] = b.split('|') as ['photo' | 'video', string];
    const p = prefix[kind];
    // Folders the person already has from an earlier sorting keep receiving photos, however few.
    const keep = (label: string) => !!opts.known?.has(`${p} ${year}/${p} ${sanitizeName(label)}`.slice(0, 200));
    plans.set(b, foldersFor(counts, totals.get(b)!, keep));
  }

  const takenByDir = new Map<string, Set<string>>();
  return inputs.map((i) => {
    const p = prefix[i.item.kind];
    const dirs: [string, string] = [`${p} ${yearOf(i)}`, `${p} ${sanitizeName(category(i, hasOwnFolder(i) ? plans.get(bucket(i)) : undefined))}`.slice(0, 90)];
    const key = dirs.join('/').toLowerCase();
    const taken = takenByDir.get(key) ?? takenByDir.set(key, new Set()).get(key)!;
    const name = i.item.name, dot = name.lastIndexOf('.');
    const [base, ext] = dot > 0 ? [name.slice(0, dot), name.slice(dot)] : [name, ''];
    const safeExt = ext.replace(/[^A-Za-z0-9.]/g, '').slice(0, 10);
    const fileName = uniqueName(sanitizeName(base) + safeExt, taken);
    return { itemId: i.item.id, dirs, fileName };
  });
}
