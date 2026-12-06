import 'fake-indexeddb/auto';
import { answerGroup, nextQuestion } from '../../src/ui/people';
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

test('antwoord neemt de thumb van de groep mee', async () => {
  const memory = new MemoryStore(`t-${Math.random()}`);
  const group = { ...g(2), thumb: 'data:image/jpeg;base64,BBBB' };
  const person = await answerGroup(group, 'vriend', memory);
  expect(person.thumb).toBe('data:image/jpeg;base64,BBBB');
});
