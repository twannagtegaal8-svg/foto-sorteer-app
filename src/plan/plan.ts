import type { PlanEntry, PlanInput } from '../types';
import { sanitizeName, uniqueName } from './names';

function category(i: PlanInput): string {
  if (i.tripLabel) return i.tripLabel;
  if (i.relation === 'familie') return 'Familie';
  if (i.relation === 'vriend') return 'Vrienden';
  return i.contentLabel ?? 'Overig';
}

export function buildPlan(inputs: PlanInput[]): PlanEntry[] {
  const prefix = { photo: "Foto's", video: "Video's" } as const;
  const takenByDir = new Map<string, Set<string>>();
  return inputs.map((i) => {
    const p = prefix[i.item.kind];
    const year = i.item.takenAt ? String(i.item.takenAt.getFullYear()) : 'Onbekend jaar';
    const dirs: [string, string] = [`${p} ${year}`, `${p} ${sanitizeName(category(i))}`.slice(0, 90)];
    const key = dirs.join('/').toLowerCase();
    const taken = takenByDir.get(key) ?? takenByDir.set(key, new Set()).get(key)!;
    const name = i.item.name, dot = name.lastIndexOf('.');
    const [base, ext] = dot > 0 ? [name.slice(0, dot), name.slice(dot)] : [name, ''];
    const safeExt = ext.replace(/[^A-Za-z0-9.]/g, '').slice(0, 10);
    const fileName = uniqueName(sanitizeName(base) + safeExt, taken);
    return { itemId: i.item.id, dirs, fileName };
  });
}
