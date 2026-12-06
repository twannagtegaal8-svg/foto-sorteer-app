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
  const distance = 5 * Math.sqrt(sum);
  return Math.max(0, Math.min(1, (1 - distance / 100 - 0.2) / 0.6));
}

/**
 * Clusters faces by comparing each one with the average of every group so far (not just its first member), joining the
 * best group, and finally merging groups that grew towards each other.
 */
export function clusterFaces(embeddings: number[][], threshold = CLUSTER_THRESHOLD): number[][] {
  interface G { idx: number[]; sum: number[] }
  const centre = (g: G) => g.sum.map((v) => v / g.idx.length);
  const groups: G[] = [];
  embeddings.forEach((e, i) => {
    let home: G | null = null, best = threshold;
    for (const g of groups) { const s = faceSimilarity(centre(g), e); if (s >= best) { best = s; home = g; } }
    if (home) { home.idx.push(i); home.sum = home.sum.map((v, k) => v + e[k]); } else groups.push({ idx: [i], sum: [...e] });
  });
  // Merge pass (skipped for huge libraries, where it would cost more than it helps).
  while (groups.length > 1 && groups.length <= 400) {
    let a = -1, b = -1, best = threshold;
    for (let x = 0; x < groups.length; x++) {
      const cx = centre(groups[x]);
      for (let y = x + 1; y < groups.length; y++) { const s = faceSimilarity(cx, centre(groups[y])); if (s >= best) { best = s; a = x; b = y; } }
    }
    if (a < 0) break;
    groups[a].idx.push(...groups[b].idx); groups[a].sum = groups[a].sum.map((v, k) => v + groups[b].sum[k]);
    groups.splice(b, 1);
  }
  return groups.map((g) => g.idx);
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
const SAME_LOOK = 0.9;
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
