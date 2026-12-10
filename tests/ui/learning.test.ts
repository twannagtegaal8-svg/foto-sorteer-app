import 'fake-indexeddb/auto';
import { MemoryStore } from '../../src/people/memory';
import { findDiscoveries, learnFrom, isLearnable } from '../../src/ui/learning';
import { app, liveScreenshots, moveItems, rebuildEntries, removeItems, restoreItems } from '../../src/ui/store';
import type { AnalysisResult } from '../../src/pipeline/analyze';
import type { MediaItem } from '../../src/types';

const item = (id: string): MediaItem => ({ id, kind: 'photo', name: `${id}.jpg`, file: new File([], `${id}.jpg`), takenAt: new Date('2025-05-05T10:00:00'), gps: null });
/** Unit vectors at an angle: cosine between two of them is cos(angle difference). */
const at = (deg: number) => [Math.cos((deg * Math.PI) / 180), Math.sin((deg * Math.PI) / 180)];

function setup(embeds: Record<string, number[]>, labels: Record<string, string | null>) {
  const ids = Object.keys(embeds);
  const result: AnalysisResult = {
    items: ids.map(item), trips: [], contentLabels: new Map(Object.entries(labels)), faceGroups: [],
    warnings: { undecodable: 0, contentOff: false, facesOff: false, dateFromFile: 0 }, embeddings: new Map(Object.entries(embeds)), screenshots: new Set(),
    home: null, homeKnown: false,
  };
  app.memory = new MemoryStore(`t-${Math.random()}`);
  app.result = result; app.moves.clear();
  return result;
}

test('isLearnable: mensen-mappen, Overig en reizen leren niets', () => {
  setup({ a: at(0) }, { a: null });
  app.result!.trips = [{ label: 'Vakantie Spanje', itemIds: ['a'] } as never];
  expect(isLearnable('Hobby')).toBe(true);
  for (const n of ['Familie', 'Vrienden', 'Ik', 'Overig', 'Vakantie Spanje', '  ']) expect(isLearnable(n)).toBe(false);
});

test('learnFrom bewaart voorbeelden en stelt gelijkende foto’s voor, niet de andere', async () => {
  setup({ a: at(0), b: at(30), c: at(50), d: at(90) }, { a: 'Strand', b: null, c: 'Dorp', d: 'Honden' });
  await rebuildEntries();
  moveItems(['a'], 'Voetbal Daan');
  const s = await learnFrom(['a'], 'Voetbal Daan');
  expect(s?.category).toBe('Voetbal Daan');
  expect(s?.ids).toEqual(['b']); // b: cos 0.87 is above the suggestion bar of 0.68; c is 50 degrees = 0.64 and d is 90 degrees = 0
  expect((await app.memory.loadCategories())[0]).toMatchObject({ name: 'Voetbal Daan', examples: [at(0)] });
});

test('learnFrom slaat door de gebruiker verplaatste foto’s over en geeft null voor mensen-mappen', async () => {
  setup({ a: at(0), b: at(10) }, { a: null, b: null });
  await rebuildEntries();
  moveItems(['b'], 'Tuin'); // the person put b somewhere on purpose
  expect((await learnFrom(['a'], 'Hobby'))?.ids).toEqual([]);
  expect(await learnFrom(['a'], 'Familie')).toBeNull();
  expect(await app.memory.loadCategories()).toHaveLength(1);
});

test('na opnieuw indelen blijven handmatige verplaatsingen en geleerde mappen bestaan', async () => {
  setup({ a: at(0), b: at(5), c: at(80) }, { a: null, b: null, c: null });
  await rebuildEntries();
  moveItems(['c'], 'Mijn map');
  await app.memory.addExamples('Hobby', [at(2)]);
  await rebuildEntries();
  const dir = (id: string) => app.entries.find((e) => e.itemId === id)!.dirs[1];
  expect(dir('c')).toBe("Foto's Mijn map");
  expect(dir('a')).toBe("Foto's Hobby");
  expect(dir('b')).toBe("Foto's Hobby");
});

test('verwijderen haalt bestanden uit de sortering en ongedaan maken zet ze terug', async () => {
  const r = setup({ a: at(0), b: at(10), c: at(20) }, { a: 'Honden', b: 'Honden', c: 'Honden' });
  r.screenshots.add('b');
  app.removed.clear();
  await rebuildEntries();
  expect(app.entries).toHaveLength(3);
  expect(liveScreenshots()).toEqual(['b']);
  expect(removeItems(['b', 'c'])).toEqual(['b', 'c']);
  expect(app.entries.map((e) => e.itemId)).toEqual(['a']);
  expect(liveScreenshots()).toEqual([]);
  expect(removeItems(['b'])).toEqual([]); // already gone
  await rebuildEntries();
  expect(app.entries).toHaveLength(1); // a rebuild keeps them out
  await restoreItems(['b', 'c']);
  expect(app.entries).toHaveLength(3);
  app.removed.clear();
});

test('findDiscoveries rekent alleen opnieuw als Overig verandert', async () => {
  setup({ a: at(0), b: at(1), c: at(2), d: at(90) }, { a: null, b: null, c: null, d: null });
  await rebuildEntries();
  const first = findDiscoveries();
  expect(first).toEqual([['a', 'b', 'c']]);
  expect(findDiscoveries()).toBe(first); // asked on every redraw of the folder view: not worked out again
  moveItems(['c'], 'Hobby');
  expect(findDiscoveries()).toEqual([]); // two alike photos left in Overig is not enough
});
