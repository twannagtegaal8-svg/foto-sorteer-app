import type { PersonRecord } from '../types';

export const CLUSTER_THRESHOLD = 0.85;
export const MATCH_THRESHOLD = 0.85;

export function cosineSimilarity(a: number[], b: number[]): number {
  let dot = 0, na = 0, nb = 0;
  for (let i = 0; i < a.length; i++) { dot += a[i] * b[i]; na += a[i] * a[i]; nb += b[i] * b[i]; }
  return na === 0 || nb === 0 ? 0 : dot / Math.sqrt(na * nb);
}

/** Greedy clustering: each embedding joins the first group whose first member is similar enough. */
export function clusterFaces(embeddings: number[][], threshold = CLUSTER_THRESHOLD): number[][] {
  const groups: number[][] = [];
  embeddings.forEach((e, i) => {
    const g = groups.find((grp) => cosineSimilarity(embeddings[grp[0]], e) >= threshold);
    if (g) g.push(i); else groups.push([i]);
  });
  return groups;
}

export function matchPerson(embedding: number[], people: PersonRecord[], threshold = MATCH_THRESHOLD): PersonRecord | null {
  let best: PersonRecord | null = null, bestSim = threshold;
  for (const p of people) {
    const s = cosineSimilarity(embedding, p.embedding);
    if (s >= bestSim) { best = p; bestSim = s; }
  }
  return best;
}
