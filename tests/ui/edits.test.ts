import { categoryOptions, moveEntry, moveMany, renameCategory } from '../../src/ui/edits';
import type { PlanEntry } from '../../src/types';

const e = (id: string, d0: string, d1: string, name = `${id}.jpg`): PlanEntry => ({ itemId: id, dirs: [d0, d1], fileName: name });

test('renameCategory hernoemt in foto’s en video’s, alle jaren', () => {
  const out = renameCategory([e('a', "Foto's 2025", "Foto's Vakantie Spanje"), e('b', "Video's 2026", "Video's Vakantie Spanje"), e('c', "Foto's 2026", "Foto's Familie")], 'Vakantie Spanje', 'Spanje 2025');
  expect(out.map((x) => x.dirs[1])).toEqual(["Foto's Spanje 2025", "Video's Spanje 2025", "Foto's Familie"]);
});
test('renameCategory ruimt verboden tekens op', () => {
  const out = renameCategory([e('a', "Foto's 2025", "Foto's X")], 'X', 'A/B?');
  expect(out[0].dirs[1]).toBe("Foto's AB");
});
test('rename naar bestaande categorie voegt samen en houdt bestandsnamen uniek', () => {
  const out = renameCategory([e('a', "Foto's 2025", "Foto's A", 'x.jpg'), e('b', "Foto's 2025", "Foto's B", 'x.jpg')], 'A', 'B');
  expect(out.map((x) => x.fileName).sort()).toEqual(['x (2).jpg', 'x.jpg']);
});
test('moveEntry verplaatst één bestand naar een andere categorie in dezelfde jaarmap', () => {
  const out = moveEntry([e('a', "Video's 2025", "Video's A")], 'a', 'Familie');
  expect(out[0].dirs).toEqual(["Video's 2025", "Video's Familie"]);
});

test('categoryOptions biedt alle mappen die Mapjesmaker kent, ook als ze nog leeg zijn, plus eigen namen en reizen', () => {
  const out = categoryOptions([e('a', "Foto's 2025", "Foto's Vakantie Spanje"), e('b', "Foto's 2025", "Foto's Mijn eigen map")]);
  for (const naam of ['Familie', 'Vrienden', 'Ik', 'Overig', 'Honden', 'Strand', 'Zonsondergang', 'Vakantie Spanje', 'Mijn eigen map']) expect(out).toContain(naam);
  expect(new Set(out).size).toBe(out.length);
  expect(out).toEqual([...out].sort((a, b) => a.localeCompare(b, 'nl')));
});

test('moveMany verplaatst meerdere bestanden in één keer en houdt namen uniek', () => {
  const out = moveMany([e('a', "Foto's 2025", "Foto's Overig", 'x.jpg'), e('b', "Foto's 2025", "Foto's Strand", 'x.jpg'), e('c', "Video's 2025", "Video's Overig")],
    new Map([['a', 'Hobby'], ['b', 'Hobby']]));
  expect(out.map((x) => x.dirs[1])).toEqual(["Foto's Hobby", "Foto's Hobby", "Video's Overig"]);
  expect(new Set(out.slice(0, 2).map((x) => x.fileName)).size).toBe(2);
  const same = [e('a', "Foto's 2025", "Foto's Overig")];
  expect(moveMany(same, new Map())).toBe(same);
});

import { byTaken, folderOrder, rangeIds } from '../../src/ui/edits';

test('folderOrder zet Overig onderaan, de rest alfabetisch', () => {
  const names = ["Foto's Overig", "Foto's Strand", "Foto's Auto's", "Foto's Honden"];
  expect([...names].sort(folderOrder)).toEqual(["Foto's Auto's", "Foto's Honden", "Foto's Strand", "Foto's Overig"]);
});
test('rangeIds geeft alles tussen twee bestanden, in beide richtingen', () => {
  const ids = ['a', 'b', 'c', 'd', 'e'];
  expect(rangeIds(ids, 'b', 'd')).toEqual(['b', 'c', 'd']);
  expect(rangeIds(ids, 'd', 'b')).toEqual(['b', 'c', 'd']);
  expect(rangeIds(ids, 'c', 'c')).toEqual(['c']);
  expect(rangeIds(ids, 'x', 'c')).toEqual(['c']); // anchor no longer in the list
});
test('byTaken: oudste eerst, zonder datum onderaan, gelijke data op naam', () => {
  const d = (s: string) => new Date(s);
  const list = [
    { fileName: 'IMG_10.jpg', takenAt: d('2025-01-02') }, { fileName: 'zonder.jpg', takenAt: null },
    { fileName: 'IMG_2.jpg', takenAt: d('2025-01-02') }, { fileName: 'eerst.jpg', takenAt: d('2024-12-31') },
  ];
  expect(byTaken(list).map((x) => x.fileName)).toEqual(['eerst.jpg', 'IMG_2.jpg', 'IMG_10.jpg', 'zonder.jpg']);
  expect(list[0].fileName).toBe('IMG_10.jpg'); // the input is not changed
});
