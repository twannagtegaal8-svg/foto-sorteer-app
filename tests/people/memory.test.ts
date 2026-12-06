import 'fake-indexeddb/auto';
import { MemoryStore } from '../../src/people/memory';

let store: MemoryStore;
beforeEach(() => { store = new MemoryStore(`t-${Math.random()}`); });

test('save en load', async () => {
  await store.save({ id: 'a', embedding: [1, 2], relation: 'familie' });
  expect(await store.load()).toEqual([{ id: 'a', embedding: [1, 2], relation: 'familie' }]);
});
test('setRelation overschrijft het eerdere antwoord', async () => {
  await store.save({ id: 'a', embedding: [1], relation: 'familie' });
  await store.setRelation('a', 'vriend');
  expect((await store.load())[0].relation).toBe('vriend');
});
test('het antwoord Dit ben ik wordt bewaard en geïmporteerd', async () => {
  await store.save({ id: 'a', embedding: [1], relation: 'ik' });
  const other = new MemoryStore(`t-${Math.random()}`);
  await other.importJson(await store.exportJson());
  expect((await other.load())[0].relation).toBe('ik');
});
test('export gevolgd door import in leeg geheugen geeft dezelfde personen', async () => {
  await store.save({ id: 'a', embedding: [1], relation: 'nee' });
  const json = await store.exportJson();
  const other = new MemoryStore(`t-${Math.random()}`);
  await other.importJson(json);
  expect(await other.load()).toEqual(await store.load());
});
test('importJson met ongeldige JSON gooit een duidelijke fout en laat bestaand geheugen intact', async () => {
  await store.save({ id: 'a', embedding: [1], relation: 'familie' });
  await expect(store.importJson('{kapot')).rejects.toThrow(/geheugenbestand/i);
  await expect(store.importJson('{"personen":[{"id":1}]}')).rejects.toThrow(/geheugenbestand/i);
  expect(await store.load()).toHaveLength(1);
});
test('setRelation op onbekende id gooit', async () => {
  await expect(store.setRelation('nope', 'nee')).rejects.toThrow();
});

test('thumb wordt bewaard en geëxporteerd', async () => {
  await store.save({ id: 'a', embedding: [1], relation: 'familie', thumb: 'data:image/jpeg;base64,AAAA' });
  const other = new MemoryStore(`t-${Math.random()}`);
  await other.importJson(await store.exportJson());
  expect((await other.load())[0].thumb).toBe('data:image/jpeg;base64,AAAA');
});
test('remove vergeet een persoon', async () => {
  await store.save({ id: 'a', embedding: [1], relation: 'familie' });
  await store.remove('a');
  expect(await store.load()).toEqual([]);
});
