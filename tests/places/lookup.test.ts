import { nearestPlace, distanceKm } from '../../src/places/lookup';

test('Barcelona-coördinaten geven land ES', () => {
  const p = nearestPlace({ lat: 41.3851, lon: 2.1734 });
  expect(p?.countryCode).toBe('ES');
});
test('Maastricht-coördinaten geven NL', () => {
  const p = nearestPlace({ lat: 50.8514, lon: 5.691 });
  expect(p?.countryCode).toBe('NL');
  expect(p?.name).toMatch(/Maastricht/);
});
test('midden op de oceaan geeft null', () => {
  expect(nearestPlace({ lat: 0, lon: -30 })).toBeNull();
});
test('distanceKm Amsterdam-Parijs ≈ 430', () => {
  const d = distanceKm({ lat: 52.3676, lon: 4.9041 }, { lat: 48.8566, lon: 2.3522 });
  expect(Math.abs(d - 430)).toBeLessThan(10);
});
test('10.000 opzoekingen binnen enkele seconden', () => {
  const t = Date.now();
  for (let i = 0; i < 10000; i++) nearestPlace({ lat: 40 + (i % 100) / 10, lon: (i % 77) / 7 });
  expect(Date.now() - t).toBeLessThan(3000);
});

import { placeLabel, searchPlaces } from '../../src/places/lookup';
test('zoeken op woonplaats vindt Utrecht, ook zonder hoofdletters of accenten', () => {
  const found = searchPlaces('utre');
  expect(found.some((p) => p.name === 'Utrecht' && p.countryCode === 'NL')).toBe(true);
  expect(searchPlaces('x')).toEqual([]);
  expect(searchPlaces('Zzzzzzzz')).toEqual([]);
});
test('plaatsen in Nederland staan bovenaan en de naam krijgt het land erbij', () => {
  const [first] = searchPlaces('amsterdam');
  expect(first.countryCode).toBe('NL');
  expect(placeLabel(first)).toBe(`${first.name}, Nederland`);
});
