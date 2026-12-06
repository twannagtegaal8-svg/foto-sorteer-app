import { CLUSTER_THRESHOLD, clusterFaces, faceSimilarity, matchPerson } from '../../src/people/faces';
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
