import { duelSources } from '../../src/duel/sources';
import type { PlanEntry } from '../../src/types';

const e = (id: string, year: string, folder: string, video = false): PlanEntry =>
  ({ itemId: id, dirs: [`${video ? 'Video\'s' : 'Foto\'s'} ${year}`, `${video ? 'Video\'s' : 'Foto\'s'} ${folder}`], fileName: `${id}.jpg` });
const photo = () => true;

test('alles samen, per jaar (nieuwste eerst) en per map over de jaren heen; alleen met genoeg foto’s', () => {
  const entries = [
    e('a', '2024', 'Familie'), e('b', '2024', 'Familie'), e('c', '2024', 'Strand'), e('d', '2024', 'Strand'),
    e('e', '2025', 'Familie'), e('f', '2025', 'Familie'), e('g', '2025', 'Hond'),
  ];
  expect(duelSources(entries, photo).map((s) => [s.title, s.ids.length, s.group])).toEqual([
    ['Alle foto’s', 7, 'alles'],
    ['Foto’s uit 2024', 4, 'jaar'],
    ['Familie', 4, 'map'],
  ]);
});

test('bij elke groep hoort hoe je hem noemt in "6 foto’s ..."', () => {
  const entries = [
    e('a', '2024', 'Familie'), e('b', '2024', 'Familie'), e('c', '2024', 'Strand'), e('d', '2024', 'Strand'),
    e('e', 'Onbekend jaar', 'Familie'), e('f', 'Onbekend jaar', 'Familie'), e('g', 'Onbekend jaar', 'Familie'), e('h', 'Onbekend jaar', 'Familie'),
  ];
  expect(duelSources(entries, photo).map((s) => s.about)).toEqual(['', 'uit 2024', 'zonder jaar', 'in Familie']);
});

test('video’s en weggehaalde bestanden tellen niet mee; zonder jaar heet het zo', () => {
  const entries = [
    e('a', 'Onbekend jaar', 'Eten'), e('b', 'Onbekend jaar', 'Eten'), e('c', 'Onbekend jaar', 'Eten'), e('d', 'Onbekend jaar', 'Eten'),
    e('f', '2025', 'Hond'), e('v', '2025', 'Eten', true),
  ];
  const all = duelSources(entries, (id) => id !== 'v');
  expect(all.map((s) => s.title)).toEqual(['Alle foto’s', 'Foto’s zonder jaar', 'Eten']);
  expect(all[0].ids).toEqual(['a', 'b', 'c', 'd', 'f']);
});

test('een groep die precies alles is komt niet dubbel', () => {
  const entries = ['a', 'b', 'c', 'd'].map((id) => e(id, '2025', 'Hond'));
  expect(duelSources(entries, photo).map((s) => s.title)).toEqual(['Alle foto’s']);
});

test('te weinig foto’s: niets om uit te kiezen', () => {
  expect(duelSources([e('a', '2025', 'Hond')], photo)).toEqual([]);
});
