import type { Gps, MediaItem, Trip } from '../types';
import { distanceKm, nearestPlace } from '../places/lookup';

const AWAY_KM = 50;
const MIN_TRIP_DAYS = 2;
const MAX_GAP_DAYS = 2; // one day without GPS photos does not end a trip
const DAY_MS = 86400000;

export function estimateHome(items: MediaItem[]): Gps | null {
  const cells = new Map<string, Gps[]>();
  for (const it of items) {
    if (!it.gps) continue;
    const k = `${Math.round(it.gps.lat * 10)},${Math.round(it.gps.lon * 10)}`;
    (cells.get(k) ?? cells.set(k, []).get(k)!).push(it.gps);
  }
  let best: Gps[] | null = null;
  for (const g of cells.values()) if (!best || g.length > best.length) best = g;
  if (!best) return null;
  return {
    lat: best.reduce((s, g) => s + g.lat, 0) / best.length,
    lon: best.reduce((s, g) => s + g.lon, 0) / best.length,
  };
}

const dayNumber = (d: Date) => Math.floor(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / DAY_MS);

function mostCommon(values: string[]): string | null {
  const c = new Map<string, number>();
  for (const v of values) c.set(v, (c.get(v) ?? 0) + 1);
  let best: string | null = null, n = 0;
  for (const [v, k] of c) if (k > n) { best = v; n = k; }
  return best;
}

export function detectTrips(items: MediaItem[], home: Gps | null): Trip[] {
  if (!home) return [];
  const dated = items.filter((i) => i.takenAt).sort((a, b) => a.takenAt!.getTime() - b.takenAt!.getTime());
  const isAway = (i: MediaItem) => !!i.gps && distanceKm(home, i.gps) > AWAY_KM;
  const homeDays = new Set(dated.filter((i) => i.gps && !isAway(i)).map((i) => dayNumber(i.takenAt!)));
  const awayDays = [...new Set(dated.filter(isAway).map((i) => dayNumber(i.takenAt!)))].sort((a, b) => a - b);

  // Group away days into runs.
  const runs: number[][] = [];
  for (const d of awayDays) {
    const run = runs[runs.length - 1];
    const prev = run?.[run.length - 1];
    const brokenByHome = prev !== undefined && [...homeDays].some((h) => h > prev && h < d);
    if (run && d - prev! <= MAX_GAP_DAYS && !brokenByHome) run.push(d);
    else runs.push([d]);
  }

  const homeCountry = nearestPlace(home)?.countryCode ?? null;
  const names = new Intl.DisplayNames(['nl'], { type: 'region' });
  const trips: Trip[] = [];
  const seenLabels = new Map<string, number>();

  for (const run of runs) {
    if (run.length < MIN_TRIP_DAYS) continue;
    const first = run[0], last = run[run.length - 1];
    const members = dated.filter((i) => {
      const d = dayNumber(i.takenAt!);
      return d >= first && d <= last && (i.gps === null || isAway(i));
    });
    const places = members.filter((i) => i.gps).map((i) => nearestPlace(i.gps!)).filter((p) => p !== null);
    const country = mostCommon(places.map((p) => p!.countryCode));
    let base: string;
    if (!country) base = 'Vakantie';
    else if (country !== homeCountry) base = `Vakantie ${names.of(country) ?? country}`;
    else base = `Vakantie ${mostCommon(places.filter((p) => p!.countryCode === country).map((p) => p!.name))}`;

    const year = members[0].takenAt!.getFullYear();
    const key = `${year}|${base}`;
    const count = (seenLabels.get(key) ?? 0) + 1;
    seenLabels.set(key, count);
    trips.push({
      id: `trip-${trips.length + 1}`,
      label: count > 1 ? `${base} ${count}` : base,
      start: members[0].takenAt!, end: members[members.length - 1].takenAt!,
      itemIds: members.map((i) => i.id),
    });
  }
  return trips;
}
