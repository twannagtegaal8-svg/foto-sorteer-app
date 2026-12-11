import type { PersonRecord, Relation } from '../types';

/**
 * Two faces count as the same person from this similarity upwards. Measured on real photos: the same person scored
 * about 0.5 to 0.6 across photos and different, unrelated people mostly below 0.45. Relatives and babies can score
 * higher, so some look-alikes will be grouped together.
 */
export const CLUSTER_THRESHOLD = 0.55;
export const MATCH_THRESHOLD = 0.55;

/**
 * Similarity between two face descriptors from 0 (different) to 1 (same): the model's own distance scale
 * (euclidean distance times 5), mapped so that a distance of 20 or less is 1 and a distance of 80 or more is 0. Unlike cosine this keeps the
 * length of the descriptor, which carries useful information for these models.
 */
export function faceSimilarity(a: number[], b: number[]): number {
  let sum = 0;
  for (let i = 0; i < a.length; i++) sum += (a[i] - b[i]) ** 2;
  return simFromSum(sum);
}

const simFromSum = (sumOfSquares: number) => {
  const distance = 5 * Math.sqrt(sumOfSquares);
  return Math.max(0, Math.min(1, (1 - distance / 100 - 0.2) / 0.6));
};
/** The euclidean distance at which two descriptors score exactly `similarity` (the inverse of faceSimilarity, before it is capped at 1). */
const reach = (similarity: number) => Math.max(0, 20 * (0.8 - 0.6 * similarity));
/** Squared distance beyond which a pair can no longer reach `similarity` (a hair of slack for rounding). */
const limitSq = (similarity: number) => reach(similarity) ** 2 * (1 + 1e-9) + 1e-12;

/** Squared distance between two rows, or Infinity as soon as it is clearly past `limit` (most pairs are far apart, so this stops early). */
function sqDist(a: Float64Array, ao: number, b: Float64Array, bo: number, d: number, limit: number): number {
  let sum = 0;
  for (let i = 0; i < d; i += 32) {
    const end = Math.min(d, i + 32);
    for (let k = i; k < end; k++) { const x = a[ao + k] - b[bo + k]; sum += x * x; }
    if (sum > limit) return Infinity;
  }
  return sum;
}

/** Above this many groups the merge pass is skipped (its table would grow too large). */
const MERGE_LIMIT = 1000;
const SLICE_MS = 25;

/**
 * Clusters faces by comparing each one with the average of every group so far (not just its first member), joining the
 * best group, and finally merging groups that grew towards each other.
 *
 * Written as a generator that gives way every few milliseconds, so a page can stay responsive while thousands of faces are
 * grouped. Averages are kept up to date instead of recomputed, the coordinates are compared from the most telling one
 * onwards, and a comparison stops as soon as two faces are clearly too far apart.
 */
function* clusterSteps(embeddings: number[][], threshold: number): Generator<void, number[][]> {
  const n = embeddings.length;
  if (!n) return [];
  const d = embeddings[0].length;

  // Put the coordinates that differ most between faces first, so far-apart faces are recognised after a few of them.
  const mean = new Float64Array(d), variance = new Float64Array(d);
  for (const e of embeddings) for (let k = 0; k < d; k++) mean[k] += e[k] / n;
  for (const e of embeddings) for (let k = 0; k < d; k++) variance[k] += (e[k] - mean[k]) ** 2;
  const order = Array.from({ length: d }, (_, k) => k).sort((a, b) => variance[b] - variance[a]);
  const data = new Float64Array(n * d);
  const norms = new Float64Array(n);
  embeddings.forEach((e, i) => {
    let sq = 0;
    for (let k = 0; k < d; k++) { const v = e[order[k]]; data[i * d + k] = v; sq += v * v; }
    norms[i] = Math.sqrt(sq);
  });

  interface G { idx: number[]; sum: Float64Array; centre: Float64Array; norm: number }
  const refresh = (g: G) => {
    let sq = 0;
    for (let k = 0; k < d; k++) { const v = g.sum[k] / g.idx.length; g.centre[k] = v; sq += v * v; }
    g.norm = Math.sqrt(sq);
  };
  const groups: G[] = [];
  let last = performance.now();

  for (let i = 0; i < n; i++) {
    let home: G | null = null, best = threshold;
    for (const g of groups) {
      const lim = limitSq(best);
      if ((g.norm - norms[i]) ** 2 > lim) continue; // two faces cannot be closer than the difference of their lengths
      const sum = sqDist(g.centre, 0, data, i * d, d, lim);
      if (sum === Infinity) continue;
      const s = simFromSum(sum);
      if (s >= best) { best = s; home = g; }
    }
    if (home) {
      home.idx.push(i);
      for (let k = 0; k < d; k++) home.sum[k] += data[i * d + k];
      refresh(home);
    } else {
      const g: G = { idx: [i], sum: data.slice(i * d, i * d + d), centre: new Float64Array(d), norm: 0 };
      refresh(g);
      groups.push(g);
    }
    if (performance.now() - last > SLICE_MS) { yield; last = performance.now(); }
  }

  // Merge pass: join the two most alike groups, again and again, until no pair is close enough.
  const m = groups.length;
  if (m > 1 && m <= MERGE_LIMIT) {
    const alive = new Array<boolean>(m).fill(true);
    const sim = new Float64Array(m * m).fill(-1); // sim[x * m + y] for x < y; -1 = not close enough
    const lim = limitSq(threshold);
    const measure = (x: number, y: number) => {
      const gx = groups[x], gy = groups[y];
      sim[x * m + y] = -1;
      if ((gx.norm - gy.norm) ** 2 > lim) return;
      const sum = sqDist(gx.centre, 0, gy.centre, 0, d, lim);
      if (sum === Infinity) return;
      const s = simFromSum(sum);
      if (s >= threshold) sim[x * m + y] = s;
    };
    for (let x = 0; x < m; x++) {
      for (let y = x + 1; y < m; y++) measure(x, y);
      if (performance.now() - last > SLICE_MS) { yield; last = performance.now(); }
    }
    for (;;) {
      let a = -1, b = -1, best = threshold;
      for (let x = 0; x < m; x++) {
        if (!alive[x]) continue;
        for (let y = x + 1; y < m; y++) {
          if (!alive[y]) continue;
          const s = sim[x * m + y];
          if (s >= best) { best = s; a = x; b = y; }
        }
      }
      if (a < 0) break;
      const ga = groups[a], gb = groups[b];
      ga.idx.push(...gb.idx);
      for (let k = 0; k < d; k++) ga.sum[k] += gb.sum[k];
      refresh(ga);
      alive[b] = false;
      for (let y = 0; y < m; y++) {
        if (!alive[y] || y === a) continue;
        if (y < a) measure(y, a); else measure(a, y);
      }
      if (performance.now() - last > SLICE_MS) { yield; last = performance.now(); }
    }
    return groups.filter((_, i) => alive[i]).map((g) => g.idx);
  }
  return groups.map((g) => g.idx);
}

/** Group faces that belong to one person. Returns the indexes of each group. */
export function clusterFaces(embeddings: number[][], threshold = CLUSTER_THRESHOLD): number[][] {
  const steps = clusterSteps(embeddings, threshold);
  for (;;) { const r = steps.next(); if (r.done) return r.value; }
}

/** Same as clusterFaces, but gives the page time to breathe while it works (for thousands of faces). */
export async function clusterFacesAsync(embeddings: number[][], threshold = CLUSTER_THRESHOLD): Promise<number[][]> {
  const steps = clusterSteps(embeddings, threshold);
  for (;;) {
    const r = steps.next();
    if (r.done) return r.value;
    await new Promise<void>((res) => setTimeout(res, 0));
  }
}

/** Every look Mapjesmaker has of a person: the first one plus later additions. */
export const looksOf = (p: PersonRecord): number[][] => [p.embedding, ...(p.extra ?? [])];
/** How well a face matches a person: the best match over all of their looks. */
export const personSimilarity = (embedding: number[], p: PersonRecord) => Math.max(...looksOf(p).map((l) => faceSimilarity(embedding, l)));

export function matchPerson(embedding: number[], people: PersonRecord[], threshold = MATCH_THRESHOLD): PersonRecord | null {
  let best: PersonRecord | null = null, bestSim = threshold;
  for (const p of people) {
    const s = personSimilarity(embedding, p);
    if (s >= bestSim) { best = p; bestSim = s; }
  }
  return best;
}

/** A face that is not quite a match for anyone, but comes close to someone the person already put in the same group. */
export const NEAR_THRESHOLD = 0.45;
export function nearestPerson(embedding: number[], people: PersonRecord[], relation: Relation, threshold = NEAR_THRESHOLD): PersonRecord | null {
  let best: PersonRecord | null = null, bestSim = threshold;
  for (const p of people) {
    if (p.relation !== relation) continue;
    const s = personSimilarity(embedding, p);
    if (s >= bestSim) { best = p; bestSim = s; }
  }
  return best;
}

const MAX_EXTRA = 6;
export const SAME_LOOK = 0.9;
/** The person with one more look added (skipped when it adds nothing new); the oldest extra look goes first past the limit. */
export function withLook(p: PersonRecord, embedding: number[]): PersonRecord {
  if (looksOf(p).some((l) => faceSimilarity(embedding, l) >= SAME_LOOK)) return p;
  return { ...p, extra: [...(p.extra ?? []), embedding].slice(-MAX_EXTRA) };
}

/** Average of vectors where each counts as much as its weight. */
export function weightedMean(vs: number[][], weights: number[]): number[] {
  const total = weights.reduce((a, b) => a + b, 0) || 1;
  return vs[0].map((_, i) => vs.reduce((s, v, k) => s + v[i] * weights[k], 0) / total);
}
