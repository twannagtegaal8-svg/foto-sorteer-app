import { groupOf } from '../ai/labels';
import type { PlanEntry, PlanInput } from '../types';
import { sanitizeName, uniqueName } from './names';

/** A subject with fewer photos than this in a year falls back to its broader group... */
const MIN_PER_FOLDER = 2;
/** ...but only when that year has enough files for tiny folders to be clutter. */
const CROWDED_ABOVE = 12;

const yearOf = (i: PlanInput) => (i.item.takenAt ? String(i.item.takenAt.getFullYear()) : 'Onbekend jaar');
const hasOwnFolder = (i: PlanInput) => !i.tripLabel && !i.relation;

function category(i: PlanInput, fallBack: boolean): string {
  if (i.tripLabel) return i.tripLabel;
  if (i.relation === 'familie') return 'Familie';
  if (i.relation === 'vriend') return 'Vrienden';
  if (i.relation === 'ik') return 'Ik';
  if (!i.contentLabel) return 'Overig';
  return (fallBack && groupOf(i.contentLabel)) || i.contentLabel;
}

export function buildPlan(inputs: PlanInput[]): PlanEntry[] {
  const prefix = { photo: "Foto's", video: "Video's" } as const;
  const bucket = (i: PlanInput) => `${i.item.kind}|${yearOf(i)}`;
  const totals = new Map<string, number>();
  const perLabel = new Map<string, number>();
  for (const i of inputs) {
    totals.set(bucket(i), (totals.get(bucket(i)) ?? 0) + 1);
    if (hasOwnFolder(i) && i.contentLabel) {
      const k = `${bucket(i)}|${i.contentLabel}`;
      perLabel.set(k, (perLabel.get(k) ?? 0) + 1);
    }
  }
  const tooSmall = (i: PlanInput) =>
    !!i.contentLabel && hasOwnFolder(i) && (totals.get(bucket(i)) ?? 0) > CROWDED_ABOVE &&
    (perLabel.get(`${bucket(i)}|${i.contentLabel}`) ?? 0) < MIN_PER_FOLDER;

  const takenByDir = new Map<string, Set<string>>();
  return inputs.map((i) => {
    const p = prefix[i.item.kind];
    const dirs: [string, string] = [`${p} ${yearOf(i)}`, `${p} ${sanitizeName(category(i, tooSmall(i)))}`.slice(0, 90)];
    const key = dirs.join('/').toLowerCase();
    const taken = takenByDir.get(key) ?? takenByDir.set(key, new Set()).get(key)!;
    const name = i.item.name, dot = name.lastIndexOf('.');
    const [base, ext] = dot > 0 ? [name.slice(0, dot), name.slice(dot)] : [name, ''];
    const safeExt = ext.replace(/[^A-Za-z0-9.]/g, '').slice(0, 10);
    const fileName = uniqueName(sanitizeName(base) + safeExt, taken);
    return { itemId: i.item.id, dirs, fileName };
  });
}
