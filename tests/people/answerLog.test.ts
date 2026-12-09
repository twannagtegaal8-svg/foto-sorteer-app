import 'fake-indexeddb/auto';
import { MemoryStore } from '../../src/people/memory';
import { answer, skip, undoLast, type Step } from '../../src/people/answerLog';
import type { FaceGroup } from '../../src/pipeline/analyze';

/** A face descriptor of person k (distinct people are far apart; the tiny noise is another look of the same person). */
const emb = (k: number, noise = 0) => Array.from({ length: 16 }, (_, i) => (i === k ? 8 : 0) + (i > 5 ? noise * (i % 3) : 0));
const group = (k: number, ids: string[] = [`m${k}`], noise = 0): FaceGroup => ({ embedding: emb(k, noise), itemIds: ids, known: null, thumb: null });
const setup = () => ({ memory: new MemoryStore(`a-${Math.random()}`), log: [] as Step[], skipped: new Set<FaceGroup>() });
const people = async (m: MemoryStore) => (await m.load()).sort((a, b) => a.relation.localeCompare(b.relation));

test('één antwoord teruggaan: geheugen leeg, vraag komt terug met antwoord en naam', async () => {
  const { memory, log, skipped } = setup();
  const g = group(0);
  await answer(log, memory, [g], 'familie', 'Oma');
  expect(await people(memory)).toHaveLength(1);
  expect(g.known).not.toBeNull();
  const back = await undoLast(log, memory, skipped);
  expect(back).toMatchObject({ group: g, relation: 'familie', name: 'Oma', conflicts: [] });
  expect(await people(memory)).toHaveLength(0);
  expect(g.known).toBeNull();
  expect(log).toHaveLength(0);
});

test('een antwoord wijzigen: terug en opnieuw antwoorden geeft één persoon met de nieuwe relatie, geen dubbele', async () => {
  const { memory, log, skipped } = setup();
  const g = group(0);
  await answer(log, memory, [g], 'familie');
  await undoLast(log, memory, skipped);
  await answer(log, memory, [g], 'vriend');
  const now = await people(memory);
  expect(now).toHaveLength(1);
  expect(now[0].relation).toBe('vriend');
  expect(g.known?.id).toBe(now[0].id);
});

test('meerdere antwoorden teruggaan, één voor één in omgekeerde volgorde', async () => {
  const { memory, log, skipped } = setup();
  const [a, b, c] = [group(0), group(1), group(2)];
  await answer(log, memory, [a], 'familie');
  await answer(log, memory, [b], 'vriend');
  await answer(log, memory, [c], 'ik');
  expect((await undoLast(log, memory, skipped))!.group).toBe(c);
  expect((await people(memory)).map((p) => p.relation)).toEqual(['familie', 'vriend']);
  expect((await undoLast(log, memory, skipped))!.group).toBe(b);
  expect((await undoLast(log, memory, skipped))!.group).toBe(a);
  expect(await people(memory)).toHaveLength(0);
  expect(await undoLast(log, memory, skipped)).toBeNull();
});

test('een antwoord dat bij een bekende persoon is gevoegd, zet die persoon terug zoals hij was (geen extra look, oude naam)', async () => {
  const { memory, log, skipped } = setup();
  await answer(log, memory, [group(0)], 'familie', 'Oma');
  const before = (await people(memory))[0];
  const other = group(0, ['m9'], 0.35); // the same person, another look
  await answer(log, memory, [other], 'familie', 'Oma Jansen');
  const merged = await people(memory);
  expect(merged).toHaveLength(1);
  expect(merged[0].name).toBe('Oma Jansen');
  await undoLast(log, memory, skipped);
  const after = await people(memory);
  expect(after).toHaveLength(1);
  expect(after[0]).toEqual(before);
  expect(other.known).toBeNull();
});

test('overslaan en weer teruggaan', async () => {
  const { memory, log, skipped } = setup();
  const g = group(0);
  skip(log, skipped, g);
  expect(skipped.has(g)).toBe(true);
  const back = await undoLast(log, memory, skipped);
  expect(back!.group).toBe(g);
  expect(back!.relation).toBeUndefined();
  expect(skipped.has(g)).toBe(false);
});

test('"iedereen op deze foto" terugdraaien zet alle groepen en personen terug', async () => {
  const { memory, log, skipped } = setup();
  const [a, b] = [group(0, ['m1']), group(1, ['m1'])];
  await answer(log, memory, [a, b], 'vriend');
  expect(await people(memory)).toHaveLength(2);
  const back = await undoLast(log, memory, skipped);
  expect(back!.group).toBe(a);
  expect(await people(memory)).toHaveLength(0);
  expect(a.known).toBeNull(); expect(b.known).toBeNull();
});

test('personen die al vóór deze sortering bekend waren blijven ongemoeid', async () => {
  const { memory, log, skipped } = setup();
  await memory.save({ id: 'oud', embedding: emb(5), relation: 'familie', name: 'Opa' });
  await answer(log, memory, [group(0)], 'vriend');
  await undoLast(log, memory, skipped);
  const now = await people(memory);
  expect(now).toHaveLength(1);
  expect(now[0].name).toBe('Opa');
});

test('een fout bij het terugzetten laat alles zoals het was en het antwoord staat nog in het logboek', async () => {
  const { memory, log, skipped } = setup();
  const g = group(0);
  await answer(log, memory, [g], 'familie');
  const real = memory.remove.bind(memory);
  memory.remove = async () => { throw new Error('opslag geweigerd'); };
  await expect(undoLast(log, memory, skipped)).rejects.toThrow('opslag geweigerd');
  memory.remove = real;
  expect(await people(memory)).toHaveLength(1);
  expect(log).toHaveLength(1);
  expect(g.known).not.toBeNull();
  expect(await undoLast(log, memory, skipped)).not.toBeNull(); // and it works once the problem is gone
});

test('een persoon die ondertussen is hernoemd wordt niet weggegooid en dat wordt gemeld', async () => {
  const { memory, log, skipped } = setup();
  const g = group(0);
  await answer(log, memory, [g], 'familie');
  const p = (await people(memory))[0];
  await memory.rename(p.id, 'Tante Ria'); // in the Mensen tab, meanwhile
  const back = await undoLast(log, memory, skipped);
  expect(back!.conflicts).toEqual([p.id]);
  expect((await people(memory))[0].name).toBe('Tante Ria');
  expect(g.known).toBeNull(); // the question is open again
});

test('een persoon die bij het terugzetten bewaard bleef, wordt bij een nieuw antwoord aangepast in plaats van dubbel aangemaakt', async () => {
  const { memory, log, skipped } = setup();
  const g = group(0);
  await answer(log, memory, [g], 'familie');
  const p = (await people(memory))[0];
  await memory.rename(p.id, 'Tante Ria');
  await undoLast(log, memory, skipped);
  await answer(log, memory, [g], 'vriend');
  const now = await people(memory);
  expect(now).toHaveLength(1);
  expect(now[0]).toMatchObject({ id: p.id, name: 'Tante Ria', relation: 'vriend' });
});
