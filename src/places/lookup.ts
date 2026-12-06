import type { Gps, Place } from '../types';
import raw from './cities.json';

const MAX_KM = 100;

export function distanceKm(a: Gps, b: Gps): number {
  const R = 6371, rad = Math.PI / 180;
  const dLat = (b.lat - a.lat) * rad, dLon = (b.lon - a.lon) * rad;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

const defaultPlaces: Place[] = (raw as [string, string, string, number, number][]).map(
  ([name, countryCode, region, lat, lon]) => ({ name, countryCode, region, lat, lon }),
);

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
export function nearestPlace(gps: Gps, places: Place[] = defaultPlaces): Place | null {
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
