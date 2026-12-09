import 'fake-indexeddb/auto';
import { MemoryStore } from '../../src/people/memory';
import { revert, snapshot, touched } from '../../src/people/changes';
import type { PersonRecord } from '../../src/types';

const person = (id: string, relation: PersonRecord['relation'] = 'familie', extra: Partial<PersonRecord> = {}): PersonRecord => ({ id, embedding: [1, 2, 3], relation, ...extra });
const fresh = () => new MemoryStore(`c-${Math.random()}`);
const all = async (m: MemoryStore) => Object.fromEntries((await m.load()).map((p) => [p.id, p]));

test('touched: alleen wat verschilt, verdwijnt of erbij komt', async () => {
  const m = fresh(); await m.save(person('a')); await m.save(person('b'));
  const before = await snapshot(m);
  await m.setRelation('a', 'vriend'); await m.save(person('c'));
  expect(touched(before, await snapshot(m)).sort()).toEqual(['a', 'c']);
});

test('terugzetten: een gewijzigde relatie komt terug', async () => {
  const m = fresh(); await m.save(person('a'));
  const before = await snapshot(m);
  await m.setRelation('a', 'nee');
  const after = await snapshot(m);
  const r = await revert(m, { before, after });
  expect(r.conflicts).toEqual([]);
  expect((await all(m)).a.relation).toBe('familie');
});

test('terugzetten: een nieuwe persoon verdwijnt weer (geen dubbelen achterlaten)', async () => {
  const m = fresh(); await m.save(person('a'));
  const before = await snapshot(m);
  await m.save(person('b', 'vriend'));
  await revert(m, { before, after: await snapshot(m) });
  expect(Object.keys(await all(m))).toEqual(['a']);
});

test('terugzetten: een verwijderde persoon komt terug', async () => {
  const m = fresh(); await m.save(person('a', 'familie', { name: 'Oma' }));
  const before = await snapshot(m);
  await m.remove('a');
  await revert(m, { before, after: await snapshot(m) });
  expect((await all(m)).a.name).toBe('Oma');
});

test('wat ondertussen elders is aangepast wordt niet overschreven, maar gemeld', async () => {
  const m = fresh(); await m.save(person('a')); await m.save(person('b'));
  const before = await snapshot(m);
  await m.setRelation('a', 'vriend'); await m.setRelation('b', 'vriend');
  const after = await snapshot(m);
  await m.rename('a', 'Opa'); // later, elsewhere
  const r = await revert(m, { before, after });
  expect(r.conflicts).toEqual(['a']);
  const now = await all(m);
  expect(now.a.name).toBe('Opa');
  expect(now.a.relation).toBe('vriend'); // untouched
  expect(now.b.relation).toBe('familie'); // the rest was restored
});

test('een fout halverwege zet alles terug zoals het was en gooit door', async () => {
  const m = fresh(); await m.save(person('a')); await m.save(person('b'));
  const before = await snapshot(m);
  await m.setRelation('a', 'vriend'); await m.setRelation('b', 'vriend');
  const after = await snapshot(m);
  const real = m.save.bind(m);
  let calls = 0;
  m.save = async (p: PersonRecord) => { if (++calls === 2) throw new Error('schijf vol'); return real(p); };
  await expect(revert(m, { before, after })).rejects.toThrow('schijf vol');
  m.save = real;
  const now = await all(m);
  expect(now.a.relation).toBe('vriend');
  expect(now.b.relation).toBe('vriend');
});
