import 'fake-indexeddb/auto';
import { MemoryStore } from '../../src/people/memory';
import { storageBlocked } from '../../src/people/keep';

let store: MemoryStore;
beforeEach(() => { store = new MemoryStore(`t-${Math.random()}`); });

test('save en load', async () => {
  await store.save({ id: 'a', embedding: [1, 2], relation: 'familie' });
  expect(await store.load()).toEqual([{ id: 'a', embedding: [1, 2], relation: 'familie' }]);
});
test('count telt de personen zonder ze in te lezen', async () => {
  expect(await store.count()).toBe(0);
  await store.save({ id: 'a', embedding: [1], relation: 'familie' });
  await store.save({ id: 'b', embedding: [2], relation: 'vriend' });
  await store.save({ id: 'a', embedding: [1], relation: 'nee' }); // the same person again is still one person
  expect(await store.count()).toBe(2);
  await store.remove('a');
  expect(await store.count()).toBe(1);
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

test('geleerde mappen: toevoegen, voorbeelden bewaren, dubbele overslaan en vergeten', async () => {
  await store.addCategory('Hobby');
  expect(await store.loadCategories()).toEqual([{ name: 'Hobby', examples: [] }]);
  await store.addExamples('Hobby', [[1, 0], [1, 0], [0, 1]]);
  expect((await store.loadCategories())[0].examples).toEqual([[1, 0], [0, 1]]);
  await store.removeCategory('Hobby');
  expect(await store.loadCategories()).toEqual([]);
});
test('geleerde mappen houden maximaal 24 voorbeelden, de nieuwste blijven', async () => {
  const many = Array.from({ length: 30 }, (_, i) => { const v = new Array(40).fill(0); v[i] = 1; return v; });
  await store.addExamples('Veel', many);
  const ex = (await store.loadCategories())[0].examples;
  expect(ex).toHaveLength(24);
  expect(ex.at(-1)).toEqual(many[29]);
});
test('geleerde mappen blijven bewaard na opnieuw openen van de database', async () => {
  const name = `t-${Math.random()}`;
  await new MemoryStore(name).addExamples('Voetbal', [[1, 0]]);
  expect(await new MemoryStore(name).loadCategories()).toEqual([{ name: 'Voetbal', examples: [[1, 0]] }]);
});
test('geheugenbestand met mappen wordt teruggezet; een kapot mappenlijstje wordt geweigerd', async () => {
  await store.addExamples('Voetbal', [[1, 0]]);
  const json = await store.exportJson();
  const other = new MemoryStore(`t-${Math.random()}`);
  await other.importJson(json);
  expect(await other.loadCategories()).toEqual(await store.loadCategories());
  await expect(other.importJson(JSON.stringify({ personen: [], mappen: [{ name: 1 }] }))).rejects.toThrow(/geheugenbestand/i);
  await other.importJson(JSON.stringify({ versie: 1, personen: [] })); // old files without folders still load
});

test('extra voorkomens van een persoon blijven bewaard en komen mee in de export', async () => {
  const a = new MemoryStore(`t-${Math.random()}`);
  await a.save({ id: 'p', embedding: [1, 2], relation: 'familie', extra: [[3, 4]] });
  const b = new MemoryStore(`t-${Math.random()}`);
  await b.importJson(await a.exportJson());
  expect((await b.load())[0].extra).toEqual([[3, 4]]);
  await expect(b.importJson(JSON.stringify({ personen: [{ id: 'x', embedding: [1], relation: 'familie', extra: 'nee' }] }))).rejects.toThrow();
});

test('woonplaats wordt bewaard, geëxporteerd, geïmporteerd en vergeten', async () => {
  expect(await store.loadHome()).toBeNull();
  await store.saveHome({ name: 'Utrecht', lat: 52.09, lon: 5.12 });
  expect(await store.loadHome()).toEqual({ name: 'Utrecht', lat: 52.09, lon: 5.12 });
  const other = new MemoryStore(`t-${Math.random()}`);
  await other.importJson(await store.exportJson());
  expect((await other.loadHome())?.name).toBe('Utrecht');
  await store.clearHome();
  expect(await store.loadHome()).toBeNull();
});
test('een geheugenbestand met een kapotte woonplaats wordt geweigerd', async () => {
  await expect(store.importJson(JSON.stringify({ personen: [], thuis: { name: 5 } }))).rejects.toThrow();
});

test('een naam bij een persoon wordt bewaard, aangepast en uit een geheugenbestand gelezen', async () => {
  const m = new MemoryStore(`t-${Math.random()}`);
  await m.save({ id: 'p', embedding: [1, 0], relation: 'familie', name: 'Oma' });
  expect((await m.load())[0].name).toBe('Oma');
  await m.rename('p', '  Oma Truus ');
  expect((await m.load())[0].name).toBe('Oma Truus');
  await m.rename('p', '   ');
  expect((await m.load())[0].name).toBeUndefined();
  const other = new MemoryStore(`t-${Math.random()}`);
  await other.importJson(JSON.stringify({ personen: [{ id: 'q', embedding: [1], relation: 'vriend', name: 'Piet' }] }));
  expect((await other.load())[0].name).toBe('Piet');
  await expect(other.importJson(JSON.stringify({ personen: [{ id: 'r', embedding: [1], relation: 'vriend', name: 5 }] }))).rejects.toThrow();
});

test('mag de browser niets bewaren, dan onthoudt het geheugen alles zolang de pagina open is', async () => {
  const open = indexedDB.open;
  indexedDB.open = () => { throw new DOMException('The operation is insecure.', 'SecurityError'); };
  try {
    const m = new MemoryStore(`t-${Math.random()}`);
    await m.save({ id: 'a', embedding: [1], relation: 'familie' });
    await m.rename('a', 'Oma');
    expect(await m.load()).toEqual([{ id: 'a', embedding: [1], relation: 'familie', name: 'Oma' }]);
    expect(await m.loadHome()).toBeNull();
    expect(await m.loadCategories()).toEqual([]);
    expect(storageBlocked()).toBe(true);
  } finally { indexedDB.open = open; }
});

test('hapert de opslag later even, dan is dat een fout en geen lege lijst met mensen', async () => {
  await store.save({ id: 'a', embedding: [1], relation: 'familie' });
  const once = vi.spyOn(IDBDatabase.prototype, 'transaction').mockImplementationOnce(() => { throw new DOMException('Connection to Indexed Database server lost', 'UnknownError'); });
  await expect(store.load()).rejects.toThrow(/server lost/);
  once.mockRestore();
  expect(await store.load()).toHaveLength(1);
});
