/** Fingerprints are normalised, so the dot product is their cosine similarity. */
export const dot = (a: ArrayLike<number>, b: ArrayLike<number>) => { let d = 0; for (let i = 0; i < a.length; i++) d += a[i] * b[i]; return d; };

/** Photos this alike are the same scene, shot again (a burst, a retake, a crop). */
export const SAME_SCENE = 0.9;
/** Photos this alike belong together in a new folder worth suggesting. Same bar as filing them automatically. */
export const SAME_GROUP = 0.78;
const MAX_PAIRS = 2_000_000; // keeps huge libraries fast: beyond this the check is skipped

/**
 * A photo without a subject takes over the subject of a near-identical photo that has one, so shots of one scene end up in
 * the same folder. Changes `labels` in place and returns how many photos were helped.
 */
export function propagateLabels(labels: Map<string, string | null>, embeddings: Map<string, number[]>, threshold = SAME_SCENE): number {
  const lost: string[] = [], known: string[] = [];
  for (const [id, label] of labels) if (embeddings.has(id)) (label ? known : lost).push(id);
  if (!lost.length || !known.length || lost.length * known.length > MAX_PAIRS) return 0;
  let helped = 0;
  for (const id of lost) {
    const mine = embeddings.get(id)!;
    let best = threshold, label: string | null = null;
    for (const other of known) {
      const s = dot(mine, embeddings.get(other)!);
      if (s >= best) { best = s; label = labels.get(other)!; }
    }
    if (label) { labels.set(id, label); helped++; }
  }
  return helped;
}

/** Groups of at least `minSize` photos that look alike (largest first); each photo is in at most one group. */
export function discoverGroups(ids: string[], embeddings: Map<string, number[]>, threshold = SAME_GROUP, minSize = 3): string[][] {
  const usable = ids.filter((id) => embeddings.has(id));
  if (usable.length < minSize || usable.length * usable.length > MAX_PAIRS * 2) return [];
  // The length of each group's sum is kept: working it out again for every comparison made big folders take seconds.
  interface Group { ids: string[]; sum: Float64Array; length: number }
  const groups: Group[] = [];
  for (const id of usable) {
    const e = Float64Array.from(embeddings.get(id)!);
    let home: Group | null = null, best = threshold;
    for (const g of groups) {
      const s = dot(e, g.sum) / g.length;
      if (s >= best) { best = s; home = g; }
    }
    if (!home) { home = { ids: [], sum: new Float64Array(e.length), length: 1 }; groups.push(home); }
    home.ids.push(id);
    for (let i = 0; i < e.length; i++) home.sum[i] += e[i];
    home.length = Math.sqrt(dot(home.sum, home.sum)) || 1;
  }
  return groups.filter((g) => g.ids.length >= minSize).sort((a, b) => b.ids.length - a.ids.length).map((g) => g.ids);
}
