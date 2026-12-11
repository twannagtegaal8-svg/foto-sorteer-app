import { createDuel, duelsFor, spread } from '../../src/duel/duel';

/** The same "random" numbers every run. */
const seeded = (seed = 7) => () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; };
const ids = (n: number) => Array.from({ length: n }, (_, i) => `p${i}`);

test('elk paar komt hoogstens één keer langs en nooit een foto tegen zichzelf', () => {
  const d = createDuel(ids(6), seeded());
  const seen = new Set<string>();
  for (let pair = d.next(); pair; pair = d.next()) {
    const [a, b] = pair;
    expect(a).not.toBe(b);
    const key = [a, b].sort().join('|');
    expect(seen.has(key)).toBe(false);
    seen.add(key);
    d.pick(a, b);
  }
  expect(seen.size).toBe(15); // 6 photos: every pair was shown, then it ends
});

test('minder dan twee foto’s: geen duel', () => {
  expect(createDuel([], seeded()).next()).toBeNull();
  expect(createDuel(['x'], seeded()).next()).toBeNull();
});

test('de foto die steeds wint staat bovenaan en heeft de meeste winst', () => {
  const d = createDuel(ids(10), seeded(3));
  for (let i = 0; i < duelsFor(10); i++) {
    const pair = d.next(); if (!pair) break;
    const [w, l] = Number(pair[0].slice(1)) < Number(pair[1].slice(1)) ? pair : [pair[1], pair[0]];
    d.pick(w, l);
  }
  expect(d.ranking()[0]).toBe('p0');
  expect(d.ranking()).toHaveLength(10);
  expect(d.rounds).toBe(duelsFor(10));
});

test('overslaan telt niet mee als duel en verandert niets aan de stand, maar komt niet terug', () => {
  const d = createDuel(['a', 'b', 'c'], seeded());
  const first = d.next()!;
  d.skip(first[0], first[1]);
  expect(d.rounds).toBe(0);
  const next = d.next()!;
  expect([...next].sort().join()).not.toBe([...first].sort().join());
});

test('spread: gelijkmatig verdeeld over de lijst, eerste en laatste erbij; korte lijst blijft heel', () => {
  expect(spread(ids(10), 4)).toEqual(['p0', 'p3', 'p6', 'p9']);
  expect(spread(ids(3), 5)).toEqual(ids(3));
});

test('duelsFor: genoeg om een top te zien, nooit eindeloos', () => {
  expect([4, 12, 30, 500].map(duelsFor)).toEqual([6, 16, 39, 40]);
});

test('een foto die eruit gaat komt niet meer voorbij en staat niet in de uitslag; de rest houdt zijn stand', () => {
  const d = createDuel(ids(5), seeded());
  d.pick('p4', 'p0'); d.pick('p4', 'p1');
  d.drop(['p2']);
  for (let pair = d.next(); pair; pair = d.next()) { expect(pair).not.toContain('p2'); d.skip(pair[0], pair[1]); }
  expect(d.ranking()).toHaveLength(4);
  expect(d.ranking()[0]).toBe('p4');
  expect(d.rounds).toBe(2);
});
