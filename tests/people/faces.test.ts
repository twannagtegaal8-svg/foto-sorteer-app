import { CLUSTER_THRESHOLD, clusterFaces, clusterFacesAsync, faceSimilarity, matchPerson, nearestPerson, withLook, weightedMean, personSimilarity } from '../../src/people/faces';
import type { PersonRecord } from '../../src/types';

/** Real face descriptors have a length of about 12, so small test vectors are scaled up to look like them. */
const E = (v: number[]) => v.map((x) => x * 12);

test('dezelfde vector heeft similariteit 1', () => {
  expect(faceSimilarity(E([1, 2, 3]), E([1, 2, 3]))).toBe(1);
});
test('heel verschillende vectoren hebben similariteit 0', () => {
  expect(faceSimilarity(E([1, 0]), E([0, 1]))).toBe(0);
});
test('schaal: afstand 40 (verschil 8) geeft 2/3, de drempel ligt daaronder en boven 0,5', () => {
  expect(faceSimilarity([8, 0], [0, 0])).toBeCloseTo(2 / 3);
  expect(CLUSTER_THRESHOLD).toBeGreaterThan(0.5);
  expect(CLUSTER_THRESHOLD).toBeLessThan(2 / 3);
});
test('clusterFaces voegt bijna-gelijke vectoren samen en scheidt verschillende', () => {
  const groups = clusterFaces([E([1, 0, 0]), E([0.99, 0.05, 0]), E([0, 1, 0]), E([0.01, 0.98, 0.02])]);
  expect(groups.map((g) => g.sort())).toEqual([[0, 1], [2, 3]]);
});
test('clusterFaces met lege invoer geeft lege lijst', () => {
  expect(clusterFaces([])).toEqual([]);
});
test('matchPerson geeft bekende persoon terug en null bij onbekende', () => {
  const mama: PersonRecord = { id: 'p1', embedding: E([1, 0, 0]), relation: 'familie' };
  expect(matchPerson(E([0.98, 0.05, 0]), [mama])?.id).toBe('p1');
  expect(matchPerson(E([0, 1, 0]), [mama])).toBeNull();
  expect(matchPerson(E([1, 0, 0]), [])).toBeNull();
});

test('clusterFaces vergelijkt met het gemiddelde van de groep, niet alleen met het eerste gezicht', () => {
  // 12 is too far from the first face (0) to join it, but close enough to the group's average (4)
  const e = (x: number) => [x, 0, 0];
  expect(faceSimilarity(e(0), e(12))).toBeLessThan(CLUSTER_THRESHOLD);
  const groups = clusterFaces([e(0), e(8), e(12)]).map((g) => g.sort());
  expect(groups).toEqual([[0, 1, 2]]);
});

test('clusterFaces voegt groepen samen die naar elkaar toe gegroeid zijn', () => {
  const e = (x: number) => [x, 0, 0];
  // 0 and 11 start apart; 5.5 arrives in between and the average of the first group moves close enough to the second
  expect(faceSimilarity(e(0), e(11))).toBeLessThan(CLUSTER_THRESHOLD);
  const groups = clusterFaces([e(0), e(11), e(5.5)]);
  expect(groups).toHaveLength(1);
});

test('een persoon met extra voorkomens wordt herkend aan elk voorkomen', () => {
  const kind = { id: 'k', embedding: [0, 0, 0], relation: 'familie' as const, extra: [[40, 0, 0]] };
  expect(matchPerson([40, 0, 0], [kind])?.id).toBe('k');
  expect(matchPerson([40, 0, 0], [{ ...kind, extra: undefined }])).toBeNull();
  expect(personSimilarity([40, 0, 0], kind)).toBe(1);
});

test('nearestPerson kent alleen personen met hetzelfde antwoord, die bijna lijken', () => {
  const p = { id: 'p', embedding: [0, 0, 0], relation: 'vriend' as const };
  expect(nearestPerson([9, 0, 0], [p], 'vriend')?.id).toBe('p');
  expect(nearestPerson([9, 0, 0], [p], 'familie')).toBeNull();
  expect(nearestPerson([30, 0, 0], [p], 'vriend')).toBeNull();
});

test('withLook voegt alleen nieuwe voorkomens toe en houdt er maximaal zes', () => {
  let p: PersonRecord = { id: 'p', embedding: [0, 0, 0], relation: 'ik' };
  expect(withLook(p, [0.1, 0, 0])).toBe(p);
  for (let i = 1; i <= 8; i++) p = withLook(p, [i * 10, 0, 0]);
  expect(p.extra).toHaveLength(6);
  expect(p.extra![0]).toEqual([30, 0, 0]);
});

test('weightedMean laat grote gezichten zwaarder wegen', () => {
  expect(weightedMean([[0, 0], [10, 10]], [3, 1])).toEqual([2.5, 2.5]);
});

/** The straightforward version of the grouping (slow, but easy to trust): the fast one must give the same groups. */
function referenceClusters(embeddings: number[][], threshold = CLUSTER_THRESHOLD): number[][] {
  interface G { idx: number[]; sum: number[] }
  const centre = (g: G) => g.sum.map((v) => v / g.idx.length);
  const groups: G[] = [];
  embeddings.forEach((e, i) => {
    let home: G | null = null, best = threshold;
    for (const g of groups) { const s = faceSimilarity(centre(g), e); if (s >= best) { best = s; home = g; } }
    if (home) { home.idx.push(i); home.sum = home.sum.map((v, k) => v + e[k]); } else groups.push({ idx: [i], sum: [...e] });
  });
  while (groups.length > 1 && groups.length <= 1000) {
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

function randomFaces(people: number, looks: number, dim: number, seed: number): number[][] {
  let s = seed;
  const rnd = () => (s = (s * 1664525 + 1013904223) % 4294967296) / 4294967296 - 0.5;
  const centres = Array.from({ length: people }, () => Array.from({ length: dim }, () => rnd() * 1.4));
  const faces = centres.flatMap((c) => Array.from({ length: looks }, () => c.map((v) => v + rnd() * 0.6)));
  for (let i = faces.length - 1; i > 0; i--) { const j = Math.floor((rnd() + 0.5) * (i + 1)); [faces[i], faces[j]] = [faces[j], faces[i]]; }
  return faces;
}

test.each([[6, 5, 64, 1], [20, 6, 128, 2], [40, 4, 256, 3]])('de snelle groepering geeft dezelfde groepen als de simpele (%i mensen)', (people, looks, dim, seed) => {
  const faces = randomFaces(people, looks, dim, seed);
  const norm = (g: number[][]) => g.map((x) => [...x].sort((a, b) => a - b)).sort((a, b) => a[0] - b[0]);
  expect(norm(clusterFaces(faces))).toEqual(norm(referenceClusters(faces)));
});

test('clusterFacesAsync geeft hetzelfde als clusterFaces', async () => {
  const faces = randomFaces(10, 5, 64, 9);
  expect(await clusterFacesAsync(faces)).toEqual(clusterFaces(faces));
});

test('duizenden gezichten van veel verschillende mensen blijven snel (geen minuten)', () => {
  const faces = randomFaces(600, 4, 512, 5);
  const t = performance.now();
  clusterFaces(faces);
  expect(performance.now() - t).toBeLessThan(8000);
}, 20000);
