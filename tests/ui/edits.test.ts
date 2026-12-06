import { categoryOptions, moveEntry, renameCategory } from '../../src/ui/edits';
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

test('categoryOptions biedt alle mappen die Mapjes kent, ook als ze nog leeg zijn, plus eigen namen en reizen', () => {
  const out = categoryOptions([e('a', "Foto's 2025", "Foto's Vakantie Spanje"), e('b', "Foto's 2025", "Foto's Mijn eigen map")]);
  for (const naam of ['Familie', 'Vrienden', 'Ik', 'Overig', 'Honden', 'Strand', 'Zonsondergang', 'Vakantie Spanje', 'Mijn eigen map']) expect(out).toContain(naam);
  expect(new Set(out).size).toBe(out.length);
  expect(out).toEqual([...out].sort((a, b) => a.localeCompare(b, 'nl')));
});
