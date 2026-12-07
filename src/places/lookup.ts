import type { Gps, Place } from '../types';

const MAX_KM = 100;

export function distanceKm(a: Gps, b: Gps): number {
  const R = 6371, rad = Math.PI / 180;
  const dLat = (b.lat - a.lat) * rad, dLon = (b.lon - a.lon) * rad;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

let defaultPlaces: Place[] | null = null;
let loading: Promise<Place[]> | null = null;

/**
 * The list of places (about 1 MB) is only fetched when it is needed, so the first screen opens quickly on a phone.
 * Call this once before looking places up; until it has finished, lookups find nothing.
 */
export function ensurePlaces(): Promise<Place[]> {
  loading ??= import('./cities.json').then((m) => {
    defaultPlaces = (m.default as unknown as [string, string, string, number, number][]).map(
      ([name, countryCode, region, lat, lon]) => ({ name, countryCode, region, lat, lon }),
    );
    return defaultPlaces;
  });
  return loading;
}

const cell = (lat: number, lon: number) => `${Math.floor(lat)},${Math.floor(lon)}`;
const indexCache = new WeakMap<Place[], Map<string, Place[]>>();

function indexOf(places: Place[]): Map<string, Place[]> {
  let idx = indexCache.get(places);
  if (!idx) {
    idx = new Map();
    for (const p of places) {
      const k = cell(p.lat, p.lon);
      (idx.get(k) ?? idx.set(k, []).get(k)!).push(p);
    }
    indexCache.set(places, idx);
  }
  return idx;
}

/** Nearest known place within 100 km, or null (e.g. open sea). */
export function nearestPlace(gps: Gps, places: Place[] | null = defaultPlaces): Place | null {
  if (!places) return null;
  const idx = indexOf(places);
  const dLat = Math.ceil(MAX_KM / 111);
  const dLon = Math.ceil(MAX_KM / (111 * Math.max(0.05, Math.cos((gps.lat * Math.PI) / 180))));
  let best: Place | null = null, bestD = MAX_KM;
  for (let la = Math.floor(gps.lat) - dLat; la <= Math.floor(gps.lat) + dLat; la++) {
    for (let lo = Math.floor(gps.lon) - dLon; lo <= Math.floor(gps.lon) + dLon; lo++) {
      for (const p of idx.get(`${la},${lo}`) ?? []) {
        const d = distanceKm(gps, p);
        if (d < bestD) { best = p; bestD = d; }
      }
    }
  }
  return best;
}

const plain = (t: string) => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();

/** Places whose name starts with (first) or contains what was typed. Dutch places come first, then the rest. */
export function searchPlaces(query: string, limit = 8, places: Place[] | null = defaultPlaces): Place[] {
  const q = plain(query);
  if (q.length < 2 || !places) return [];
  const starts: Place[] = [], inside: Place[] = [];
  for (const p of places) {
    const n = plain(p.name);
    if (n.startsWith(q)) starts.push(p); else if (n.includes(q)) inside.push(p);
  }
  const nl = (p: Place) => (p.countryCode === 'NL' ? 0 : 1);
  return [...starts.sort((a, b) => nl(a) - nl(b)), ...inside.sort((a, b) => nl(a) - nl(b))].slice(0, limit);
}

/** "Utrecht, Nederland" */
export function placeLabel(p: Pick<Place, 'name' | 'countryCode'>): string {
  const country = new Intl.DisplayNames(['nl'], { type: 'region' }).of(p.countryCode) ?? p.countryCode;
  return `${p.name}, ${country}`;
}
