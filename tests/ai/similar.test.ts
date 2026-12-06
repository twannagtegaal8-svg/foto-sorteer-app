import { discoverGroups, propagateLabels } from '../../src/ai/similar';

const unit = (deg: number) => [Math.cos((deg * Math.PI) / 180), Math.sin((deg * Math.PI) / 180)];

test('een foto zonder onderwerp neemt het onderwerp van een bijna identieke foto over', () => {
  const labels = new Map<string, string | null>([['a', 'Auto’s'], ['b', null], ['c', null]]);
  const emb = new Map([['a', unit(0)], ['b', unit(10)], ['c', unit(60)]]); // cos 0.98 and 0.5
  expect(propagateLabels(labels, emb)).toBe(1);
  expect(labels.get('b')).toBe('Auto’s');
  expect(labels.get('c')).toBeNull();
});

test('propagateLabels kiest de meest gelijkende en slaat foto’s zonder vingerafdruk over', () => {
  const labels = new Map<string, string | null>([['a', 'Auto’s'], ['d', 'Honden'], ['b', null], ['x', null]]);
  const emb = new Map([['a', unit(0)], ['d', unit(20)], ['b', unit(15)]]);
  propagateLabels(labels, emb);
  expect(labels.get('b')).toBe('Honden'); // 5° from Honden, 15° from Auto's
  expect(labels.get('x')).toBeNull();
});

test('discoverGroups vindt groepen van minstens drie gelijkende foto’s, grootste eerst', () => {
  const emb = new Map([
    ['a1', unit(0)], ['a2', unit(10)], ['a3', unit(-8)],
    ['b1', unit(90)], ['b2', unit(100)], ['b3', unit(95)], ['b4', unit(85)],
    ['c1', unit(180)], ['c2', unit(185)], // only two
    ['z', unit(240)],
  ]);
  const groups = discoverGroups([...emb.keys()], emb);
  expect(groups.map((g) => g.length)).toEqual([4, 3]);
  expect(groups[0]).toEqual(['b1', 'b2', 'b3', 'b4']);
  expect(groups.flat()).not.toContain('z');
});

test('discoverGroups geeft niets bij te weinig foto’s', () => {
  expect(discoverGroups(['a'], new Map([['a', unit(0)]]))).toEqual([]);
});
