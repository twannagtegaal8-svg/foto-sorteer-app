import { clear, createStore, entries, get, setMany, type UseStore } from 'idb-keyval';
import type { Box } from '../ai/faceModel';

/** What looking at one photo produced. Kept so that starting again after a crash, or adding the same photos to a new batch, is quick. */
export interface Seen {
  label: string | null; embedding: number[] | null; undecodable: boolean;
  faces: { embedding: number[]; box: Box | null; rel: number; width: number }[];
}
export interface AnalysisCache { get(key: string): Promise<Seen | undefined>; set(key: string, value: Seen): void; flush(): Promise<void> }

const VERSION = 2; // 2: face search changed (several photos at once, no dependence on the photo before). Raise when the models or the way photos are looked at change, so old results are not reused
const MAX_ENTRIES = 15_000;
export const cacheKey = (f: File) => `v${VERSION}|${f.name}|${f.size}|${f.lastModified}`;

export function idbCache(dbName = 'mapjesmaker-analyse'): AnalysisCache {
  let store: UseStore | null = null;
  const st = () => (store ??= createStore(dbName, 'foto'));
  const pending: [string, Seen][] = [];
  const flush = async () => {
    if (!pending.length) return;
    const batch = pending.splice(0);
    try { await setMany(batch, st()); } catch { /* storage full or blocked: the cache is a bonus, not a requirement */ }
  };
  return {
    get: async (key) => { try { return await get<Seen>(key, st()); } catch { return undefined; } }, // blocked storage throws at once
    set(key, value) { pending.push([key, value]); if (pending.length >= 50) void flush(); },
    flush,
  };
}

/** Keeps the cache from growing for ever: past the limit it is emptied (entries are not dated). */
export async function trimCache(dbName = 'mapjesmaker-analyse') {
  try {
    const st = createStore(dbName, 'foto');
    const all = await entries(st);
    if (all.length > MAX_ENTRIES) await clear(st);
  } catch { /* ignore */ }
}

/** The person's own wish: forget everything seen on their photos, face features included. */
export const clearCache = (dbName = 'mapjesmaker-analyse') => clear(createStore(dbName, 'foto'));
