import 'fake-indexeddb/auto';
import { folderNames, HistoryStore, knownDirs, mergeFolders, previewCandidates, summarize, withBatch, type Sorting } from '../../src/history/history';
import type { PlanEntry } from '../../src/types';

const e = (itemId: string, top: string, sub: string): PlanEntry => ({ itemId, dirs: [top, sub], fileName: `${itemId}.jpg` });
const plan = [
  e('a', "Foto's 2026", "Foto's Honden"), e('b', "Foto's 2026", "Foto's Honden"), e('c', "Foto's 2026", "Foto's Strand"),
  e('d', "Video's 2026", "Video's Strand"),
];

test('summarize telt per map en houdt hoogstens drie voorbeeldplaatjes', () => {
  const many = Array.from({ length: 6 }, (_, i) => e(`x${i}`, "Foto's 2026", "Foto's Honden"));
  const thumbs = new Map(many.map((m) => [m.itemId, `data:${m.itemId}`]));
  const [f] = summarize(many, thumbs);
  expect(f.count).toBe(6);
  expect(f.thumbs).toEqual(['data:x0', 'data:x1', 'data:x2']);
});
test('summarize sorteert op bovenste en onderste map', () => {
  expect(summarize(plan).map((f) => f.dirs.join('/'))).toEqual([
    "Foto's 2026/Foto's Honden", "Foto's 2026/Foto's Strand", "Video's 2026/Video's Strand",
  ]);
});
test('previewCandidates slaat video’s over en neemt hoogstens drie foto’s per map', () => {
  const many = Array.from({ length: 5 }, (_, i) => e(`p${i}`, "Foto's 2026", "Foto's Honden"));
  expect(previewCandidates([...many, e('v', "Video's 2026", "Video's Strand")], (id) => id !== 'v')).toEqual(['p0', 'p1', 'p2']);
});
test('mergeFolders telt op en vult voorbeeldplaatjes aan tot drie', () => {
  const old = [{ dirs: ["Foto's 2026", "Foto's Honden"] as [string, string], count: 4, thumbs: ['o1', 'o2'] }];
  const added = [
    { dirs: ["Foto's 2026", "Foto's Honden"] as [string, string], count: 2, thumbs: ['n1', 'n2'] },
    { dirs: ["Foto's 2026", "Foto's Katten"] as [string, string], count: 1, thumbs: ['k'] },
  ];
  const merged = mergeFolders(old, added);
  expect(merged.map((f) => [f.dirs[1], f.count])).toEqual([["Foto's Honden", 6], ["Foto's Katten", 1]]);
  expect(merged[0].thumbs).toEqual(['o1', 'o2', 'n1']);
  expect(old[0].count).toBe(4); // the input is not changed
});
test('knownDirs en folderNames geven de mappen van een eerdere sortering', () => {
  const s = { folders: summarize(plan) };
  expect(knownDirs(s)).toEqual(new Set(["Foto's 2026/Foto's Honden", "Foto's 2026/Foto's Strand", "Video's 2026/Video's Strand"]));
  expect(folderNames(s).sort()).toEqual(['Honden', 'Strand']);
});
test('withBatch maakt een nieuwe sortering of voegt toe aan de vorige en behoudt de bewaarmap', () => {
  const first = withBatch(null, { folders: summarize(plan), count: 4, mode: 'zip' }, 1000, () => 'id1');
  expect(first).toMatchObject({ id: 'id1', savedAt: 1000, count: 4, mode: 'zip' });
  const handle = { name: 'Foto’s op schijf' } as FileSystemDirectoryHandle;
  const second = withBatch(first, { folders: summarize([e('z', "Foto's 2026", "Foto's Honden")]), count: 1, mode: 'map', handle }, 2000);
  expect(second).toMatchObject({ id: 'id1', savedAt: 2000, count: 5, mode: 'map', folderName: 'Foto’s op schijf' });
  expect(second.handle).toBe(handle);
  expect(second.folders.find((f) => f.dirs[1] === "Foto's Honden")!.count).toBe(3);
  // Saving the next batch as a zip keeps the folder the earlier one went to
  const third = withBatch(second, { folders: [], count: 0, mode: 'zip' }, 3000);
  expect(third.handle).toBe(handle);
  expect(third.folderName).toBe('Foto’s op schijf');
});

test('HistoryStore bewaart, geeft nieuwste eerst en verwijdert', async () => {
  const store = new HistoryStore(`t-${Math.random()}`);
  const mk = (id: string, savedAt: number): Sorting => ({ id, savedAt, count: 1, mode: 'zip', folders: [] });
  await store.save(mk('oud', 1)); await store.save(mk('nieuw', 5)); await store.save(mk('midden', 3));
  expect((await store.list()).map((s) => s.id)).toEqual(['nieuw', 'midden', 'oud']);
  await store.save({ ...mk('midden', 9), count: 7 }); // same id: replaced
  expect((await store.list())[0]).toMatchObject({ id: 'midden', count: 7 });
  await store.remove('nieuw');
  expect((await store.list()).map((s) => s.id)).toEqual(['midden', 'oud']);
  expect(await store.get('nieuw')).toBeUndefined();
});
