import { createStore, del, entries, get, keys, set, type UseStore } from 'idb-keyval';

/** One drawer of things this browser keeps for Mapjesmaker. */
export interface Keep<T> {
  get(key: string): Promise<T | undefined>;
  set(key: string, value: T): Promise<void>;
  del(key: string): Promise<void>;
  values(): Promise<T[]>;
  /** How many things are kept; reads only the keys. */
  count(): Promise<number>;
}

let blocked = false;
/** Whether this browser refuses to keep anything (a private window, or site data switched off). */
export const storageBlocked = () => blocked;

/** What a browser says when a website may not keep data at all. Anything else (a full disk, say) is a real error. */
const refused = (e: unknown) => ['SecurityError', 'InvalidStateError', 'UnknownError'].includes((e as Error)?.name);

/**
 * Keeps things in the browser's own storage. A browser that does not allow that must not stop the sorting: then everything
 * is remembered only until the page is closed.
 */
export function keepIn<T>(dbName: string, storeName: string): Keep<T> {
  let store: UseStore | undefined;
  let meanwhile: Map<string, T> | null = null;
  /** Whether this drawer has worked before: then a failure is a passing hiccup, and what is in it must not be hidden. */
  let worked = false;
  async function either<R>(kept: (s: UseStore) => Promise<R>, instead: (m: Map<string, T>) => R): Promise<R> {
    if (!meanwhile) {
      try {
        const out = await kept(store ??= createStore(dbName, storeName));
        worked = true;
        return out;
      } catch (e) {
        if (worked || !refused(e)) throw e;
        blocked = true;
        meanwhile ??= new Map();
      }
    }
    return instead(meanwhile);
  }
  return {
    get: (key) => either((s) => get<T>(key, s), (m) => m.get(key)),
    set: (key, value) => either((s) => set(key, value, s), (m) => { m.set(key, value); }),
    del: (key) => either((s) => del(key, s), (m) => { m.delete(key); }),
    count: () => either(async (s) => (await keys(s)).length, (m) => m.size),
    values: () => either(async (s) => (await entries<string, T>(s)).map(([, v]) => v), (m) => [...m.values()]),
  };
}
