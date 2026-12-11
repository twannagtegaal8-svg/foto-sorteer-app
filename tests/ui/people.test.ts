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
  const groups = [[0, 0, 0], [30, 0, 0], [0, 30, 0]].map((embedding) => ({ ...inFile(['x']), embedding }));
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

test('iemand die bijna lijkt op een bekende met hetzelfde antwoord wordt een extra voorkomen van die persoon', async () => {
  const memory = new MemoryStore(`t-${Math.random()}`);
  const first = await answerGroup({ ...inFile(['a']), embedding: [0, 0, 0] }, 'familie', memory);
  // 5 * 9 = 45 away: similarity ~0.46, close but not a match
  const second = await answerGroup({ ...inFile(['b']), embedding: [9, 0, 0] }, 'familie', memory);
  expect(second.id).toBe(first.id);
  const people = await memory.load();
  expect(people).toHaveLength(1);
  expect(people[0].extra).toEqual([[9, 0, 0]]);
});

test('hetzelfde type gezicht met een ander antwoord blijft een aparte persoon', async () => {
  const memory = new MemoryStore(`t-${Math.random()}`);
  await answerGroup({ ...inFile(['a']), embedding: [0, 0, 0] }, 'familie', memory);
  await answerGroup({ ...inFile(['b']), embedding: [9, 0, 0] }, 'nee', memory);
  expect(await memory.load()).toHaveLength(2);
});

test('een naam bij het antwoord wordt bij de persoon bewaard, ook als het een bekende persoon is', async () => {
  const memory = new MemoryStore(`t-${Math.random()}`);
  const first = await answerGroup(g(2), 'familie', memory, 'Oma');
  expect(first.name).toBe('Oma');
  const again = await answerGroup(g(2), 'familie', memory, 'Oma Truus');
  expect(again.id).toBe(first.id);
  expect((await memory.load())[0].name).toBe('Oma Truus');
  const nameless = await answerGroup(g(2), 'familie', memory);
  expect(nameless.name).toBe('Oma Truus'); // no name given: keep what is there
});

test('typ je een andere naam, dan is het een andere persoon, ook als de gezichten op elkaar lijken', async () => {
  const memory = new MemoryStore(`t-${Math.random()}`);
  await answerGroup({ ...inFile(['a']), embedding: [0, 0, 0] }, 'familie', memory, 'Opa');
  // 5 * 10 apart: similarity 0.5, alike but not a match
  await answerGroup({ ...inFile(['b']), embedding: [10, 0, 0] }, 'familie', memory, 'Sam');
  expect((await memory.load()).map((p) => p.name).sort()).toEqual(['Opa', 'Sam']);
});

test('dezelfde naam (of nog geen naam) voegt een nieuw voorkomen wel samen', async () => {
  const memory = new MemoryStore(`t-${Math.random()}`);
  await answerGroup({ ...inFile(['a']), embedding: [0, 0, 0] }, 'familie', memory, 'Opa');
  await answerGroup({ ...inFile(['b']), embedding: [10, 0, 0] }, 'familie', memory, ' opa ');
  expect(await memory.load()).toHaveLength(1);
  await answerGroup({ ...inFile(['c']), embedding: [4, 6, 0] }, 'vriend', memory);
  await answerGroup({ ...inFile(['d']), embedding: [14, 6, 0] }, 'vriend', memory, 'Piet');
  const people = await memory.load();
  expect(people).toHaveLength(2);
  expect(people.find((p) => p.relation === 'vriend')!.name).toBe('Piet');
});
