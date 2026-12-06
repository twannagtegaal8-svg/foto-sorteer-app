import { detectTrips, estimateHome } from '../../src/trips/trips';
import type { Gps, MediaItem } from '../../src/types';

const MAASTRICHT: Gps = { lat: 50.85, lon: 5.69 };
const BARCELONA: Gps = { lat: 41.39, lon: 2.17 };
const GRONINGEN: Gps = { lat: 53.22, lon: 6.57 };

let n = 0;
const item = (date: string, gps: Gps | null, kind: 'photo' | 'video' = 'photo'): MediaItem => ({
  id: `i${n++}`, kind, name: `f${n}.jpg`, file: new File([], 'f'), takenAt: new Date(date), gps,
});

test('geen GPS-items geeft lege lijst en home null', () => {
  const items = [item('2025-01-01T10:00:00', null)];
  expect(estimateHome(items)).toBeNull();
  expect(detectTrips(items, null)).toEqual([]);
});

test('estimateHome kiest de plek met de meeste items', () => {
  const items = [...Array(5)].map((_, i) => item(`2025-03-0${i + 1}T10:00:00`, MAASTRICHT)).concat([item('2025-07-01T10:00:00', BARCELONA)]);
  const h = estimateHome(items)!;
  expect(Math.abs(h.lat - MAASTRICHT.lat)).toBeLessThan(0.2);
});

test('drie dagen Barcelona wordt Vakantie Spanje', () => {
  const items = [
    item('2025-03-01T10:00:00', MAASTRICHT),
    item('2025-07-10T10:00:00', BARCELONA), item('2025-07-11T10:00:00', BARCELONA), item('2025-07-12T10:00:00', BARCELONA),
  ];
  const trips = detectTrips(items, MAASTRICHT);
  expect(trips).toHaveLength(1);
  expect(trips[0].label).toBe('Vakantie Spanje');
  expect(trips[0].itemIds).toHaveLength(3);
});

test('één dag ver van huis is geen reis', () => {
  const items = [item('2025-07-10T10:00:00', BARCELONA), item('2025-07-10T18:00:00', BARCELONA)];
  expect(detectTrips(items, MAASTRICHT)).toEqual([]);
});

test('reis binnen eigen land gebruikt plaatsnaam', () => {
  const items = [item('2025-05-01T10:00:00', GRONINGEN), item('2025-05-02T10:00:00', GRONINGEN)];
  const t = detectTrips(items, MAASTRICHT);
  expect(t[0].label).toMatch(/^Vakantie Groningen/);
});

test('video zonder GPS tussen Spanje-foto’s hoort bij de reis', () => {
  const v = item('2025-07-11T12:00:00', null, 'video');
  const items = [item('2025-07-10T10:00:00', BARCELONA), v, item('2025-07-12T10:00:00', BARCELONA)];
  const t = detectTrips(items, MAASTRICHT);
  expect(t[0].itemIds).toContain(v.id);
});

test('reis over nieuwjaar blijft één reis', () => {
  const items = [item('2025-12-30T10:00:00', BARCELONA), item('2025-12-31T10:00:00', BARCELONA), item('2026-01-02T10:00:00', BARCELONA)];
  const t = detectTrips(items, MAASTRICHT);
  expect(t).toHaveLength(1);
  expect(t[0].itemIds).toHaveLength(3);
});

test('twee Spanje-reizen in één jaar worden Vakantie Spanje en Vakantie Spanje 2', () => {
  const items = [
    item('2025-03-10T10:00:00', BARCELONA), item('2025-03-11T10:00:00', BARCELONA),
    item('2025-09-10T10:00:00', BARCELONA), item('2025-09-11T10:00:00', BARCELONA),
  ];
  const labels = detectTrips(items, MAASTRICHT).map((t) => t.label);
  expect(labels).toEqual(['Vakantie Spanje', 'Vakantie Spanje 2']);
});

test('items zonder datum doen niet mee', () => {
  const items = [{ ...item('2025-07-10T10:00:00', BARCELONA), takenAt: null }];
  expect(detectTrips(items, MAASTRICHT)).toEqual([]);
});
