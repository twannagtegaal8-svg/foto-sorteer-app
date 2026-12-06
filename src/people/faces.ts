import type { PersonRecord } from '../types';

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

/** Greedy clustering: each embedding joins the first group whose first member is similar enough. */
export function clusterFaces(embeddings: number[][], threshold = CLUSTER_THRESHOLD): number[][] {
  const groups: number[][] = [];
  embeddings.forEach((e, i) => {
    const g = groups.find((grp) => faceSimilarity(embeddings[grp[0]], e) >= threshold);
    if (g) g.push(i); else groups.push([i]);
  });
  return groups;
}

export function matchPerson(embedding: number[], people: PersonRecord[], threshold = MATCH_THRESHOLD): PersonRecord | null {
  let best: PersonRecord | null = null, bestSim = threshold;
  for (const p of people) {
    const s = faceSimilarity(embedding, p.embedding);
    if (s >= bestSim) { best = p; bestSim = s; }
  }
  return best;
}
