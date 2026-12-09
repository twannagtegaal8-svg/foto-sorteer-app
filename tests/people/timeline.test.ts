import { byYear, itemsOfPerson, personEntries, yearsLabel } from '../../src/people/timeline';
import type { MediaItem, PersonRecord } from '../../src/types';

const item = (id: string, name: string, date: string | null, kind: 'photo' | 'video' = 'photo'): MediaItem =>
  ({ id, kind, name, file: new File(['x'], name), takenAt: date ? new Date(date) : null, gps: null });
const group = (personId: string | null, itemIds: string[]) =>
  ({ embedding: [1], thumb: null, itemIds, known: personId ? ({ id: personId, embedding: [1], relation: 'familie' } as PersonRecord) : null });

const a = item('m0', 'a.jpg', '2021-05-01'), b = item('m1', 'b.jpg', '2019-03-02'), c = item('m2', 'c.mp4', '2021-01-09', 'video'),
  d = item('m3', 'd.jpg', null), e = item('m4', 'e.jpg', '2024-12-31');
const result = { items: [a, b, c, d, e], faceGroups: [group('oma', ['m0', 'm1', 'm3']), group('oma', ['m1', 'm2']), group('opa', ['m4']), group(null, ['m0'])] };

test('itemsOfPerson: alles van één persoon, ook uit meerdere gezichtsgroepen, zonder dubbelen, oudste eerst, zonder datum laatst', () => {
  expect(itemsOfPerson(result, 'oma').map((i) => i.id)).toEqual(['m1', 'm2', 'm0', 'm3']);
  expect(itemsOfPerson(result, 'opa').map((i) => i.id)).toEqual(['m4']);
  expect(itemsOfPerson(result, 'niemand')).toEqual([]);
});

test('itemsOfPerson laat bestanden weg die de gebruiker uit de sortering haalde', () => {
  expect(itemsOfPerson(result, 'oma', new Set(['m2'])).map((i) => i.id)).toEqual(['m1', 'm0', 'm3']);
});

test('byYear: per jaar van oud naar nieuw, bestanden zonder datum als laatste', () => {
  const years = byYear(itemsOfPerson(result, 'oma'));
  expect(years.map((y) => [y.year, y.items.map((i) => i.id)])).toEqual([[2019, ['m1']], [2021, ['m2', 'm0']], [null, ['m3']]]);
});

test('yearsLabel: één jaar, een reeks of niets', () => {
  expect(yearsLabel([b])).toBe('2019');
  expect(yearsLabel([b, e, d])).toBe('2019 tot 2024');
  expect(yearsLabel([d])).toBe('');
});

test('personEntries: één map per persoon, daarin een map per jaar, unieke bestandsnamen en veilige namen', () => {
  const same = item('m9', 'a.jpg', '2021-06-01');
  const list = personEntries([a, same, b, d], 'Oma Truus: *');
  expect(list.map((x) => [x.itemId, x.dirs, x.fileName])).toEqual([
    ['m0', ['Oma Truus', '2021'], 'a.jpg'],
    ['m9', ['Oma Truus', '2021'], 'a (2).jpg'],
    ['m1', ['Oma Truus', '2019'], 'b.jpg'],
    ['m3', ['Oma Truus', 'Zonder datum'], 'd.jpg'],
  ]);
});
