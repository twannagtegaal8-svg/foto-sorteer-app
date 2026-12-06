import 'fake-indexeddb/auto';
import { answerGroup, answerMany, groupPeers, nextQuestion } from '../../src/ui/people';
import { MemoryStore } from '../../src/people/memory';
import type { FaceGroup } from '../../src/pipeline/analyze';

const g = (n: number, known = false): FaceGroup => ({
  embedding: [n, 0, 1], thumb: null, itemIds: Array.from({ length: n }, (_, i) => `i${i}`),
  known: known ? { id: 'k', embedding: [n, 0, 1], relation: 'familie' } : null,
});

test('nextQuestion slaat bekende groepen over en geeft null als alles bekend is', () => {
  expect(nextQuestion([g(3, true), g(2)], new Set())?.itemIds).toHaveLength(2);
  expect(nextQuestion([g(3, true)], new Set())).toBeNull();
});
test('nextQuestion neemt de grootste groep eerst en slaat overgeslagen groepen over', () => {
  const small = g(1), big = g(5);
  expect(nextQuestion([small, big], new Set())).toBe(big);
  expect(nextQuestion([small, big], new Set([big]))).toBe(small);
});
test('Ja slaat relation familie op en markeert de groep als bekend', async () => {
  const memory = new MemoryStore(`t-${Math.random()}`);
  const group = g(2);
  await answerGroup(group, 'familie', memory);
  expect((await memory.load())[0].relation).toBe('familie');
  expect(group.known?.relation).toBe('familie');
});

test('nextQuestion: bij evenveel bestanden komt het grootste gezicht eerst', () => {
  const small = { ...g(1), size: 0.05 }, big = { ...g(1), size: 0.2 };
  expect(nextQuestion([small, big], new Set())).toBe(big);
});

const inFile = (ids: string[], size = 0.1): FaceGroup => ({ embedding: [1, 0, 1], thumb: null, itemIds: ids, known: null, size });

test('groupPeers: alleen andere onbeantwoorde groepen op dezelfde ene foto', () => {
  const a = inFile(['x']), b = inFile(['x']), c = inFile(['x', 'y']), d = inFile(['z']);
  const known = { ...inFile(['x']), known: { id: 'k', embedding: [1], relation: 'familie' as const } };
  const skipped = inFile(['x']);
  expect(groupPeers(a, [a, b, c, d, known, skipped], new Set([skipped]))).toEqual([b, c]);
});
test('groupPeers: een gezicht dat op meerdere bestanden staat krijgt geen snelknop', () => {
  const many = inFile(['x', 'y']), other = inFile(['x']);
  expect(groupPeers(many, [many, other], new Set())).toEqual([]);
});

test('answerMany bewaart iedereen met dezelfde relatie', async () => {
  const memory = new MemoryStore(`t-${Math.random()}`);
  const groups = [inFile(['x']), inFile(['x']), inFile(['x'])];
  await answerMany(groups, 'familie', memory);
  expect((await memory.load()).map((p) => p.relation)).toEqual(['familie', 'familie', 'familie']);
  expect(groups.every((x) => x.known?.relation === 'familie')).toBe(true);
});

test('antwoord neemt de thumb van de groep mee', async () => {
  const memory = new MemoryStore(`t-${Math.random()}`);
  const group = { ...g(2), thumb: 'data:image/jpeg;base64,BBBB' };
  const person = await answerGroup(group, 'vriend', memory);
  expect(person.thumb).toBe('data:image/jpeg;base64,BBBB');
});
