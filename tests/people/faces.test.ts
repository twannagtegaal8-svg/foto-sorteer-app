import { clusterFaces, cosineSimilarity, matchPerson } from '../../src/people/faces';
import type { PersonRecord } from '../../src/types';

test('dezelfde vector heeft similariteit 1', () => {
  expect(cosineSimilarity([1, 2, 3], [1, 2, 3])).toBeCloseTo(1);
});
test('orthogonale vectoren hebben similariteit 0', () => {
  expect(cosineSimilarity([1, 0], [0, 1])).toBeCloseTo(0);
});
test('clusterFaces voegt bijna-gelijke vectoren samen en scheidt verschillende', () => {
  const groups = clusterFaces([[1, 0, 0], [0.99, 0.05, 0], [0, 1, 0], [0.01, 0.98, 0.02]], 0.9);
  expect(groups.map((g) => g.sort())).toEqual([[0, 1], [2, 3]]);
});
test('clusterFaces met lege invoer geeft lege lijst', () => {
  expect(clusterFaces([])).toEqual([]);
});
test('matchPerson geeft bekende persoon terug en null bij onbekende', () => {
  const mama: PersonRecord = { id: 'p1', embedding: [1, 0, 0], relation: 'familie' };
  expect(matchPerson([0.98, 0.05, 0], [mama], 0.9)?.id).toBe('p1');
  expect(matchPerson([0, 1, 0], [mama], 0.9)).toBeNull();
  expect(matchPerson([1, 0, 0], [])).toBeNull();
});
