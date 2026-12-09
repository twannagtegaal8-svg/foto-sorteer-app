import { createStore, type UseStore } from 'idb-keyval';
import { problem } from './validate';
import type { SessionBase, SessionState, Summary } from './types';

/** Another tab has this sorting open, or the sorting was replaced there. Nothing was written. */
export class SessionConflict extends Error {
  constructor(readonly why: 'live' | 'replaced') { super(why === 'live' ? 'Deze sortering is open in een ander tabblad' : 'De bewaarde sortering is in een ander tabblad vervangen'); this.name = 'SessionConflict'; }
}

/** A tab that has not shown a sign of life for this long is taken to be gone (closed, crashed, asleep). */
export const STALE_MS = 90_000;
const slot = (seq: number) => `state:${seq % 2}`;
interface Owner { tab: string; beat: number }

export type ReadResult =
  | { kind: 'none' }
  | { kind: 'ok'; base: SessionBase; state: SessionState; owner: Owner | null }
  | { kind: 'corrupt'; reason: string };

export interface WriteInput {
  /** Only the first time for a sorting: what the look at the photos produced. It goes in the same transaction as the state. */
  base?: SessionBase;
  state: SessionState;
  tab: string;
  /** The sorting this tab believes is stored now (null: none). If something else is stored, someone else replaced it. */
  expectBase: string | null;
  /** The person chose to take over from another tab, or to replace what is stored. */
  takeover?: boolean;
  now?: number;
}

const done = (tx: IDBTransaction) => new Promise<void>((res, rej) => { tx.oncomplete = () => res(); tx.onabort = () => rej(tx.error ?? new DOMException('afgebroken', 'AbortError')); tx.onerror = () => rej(tx.error); });
const ask = <T>(r: IDBRequest<T>) => new Promise<T>((res, rej) => { r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });

/**
 * A saved sorting in IndexedDB: one `base` (written once) and two alternating `state` slots, so a half-finished or
 * damaged write always leaves the previous state to go back to. Every write is one transaction: all or nothing.
 */
export class SessionStore {
  private store: UseStore;
  private failNext: Error | null = null;
  constructor(dbName = 'mapjesmaker-sessie') { this.store = createStore(dbName, 'sessie'); }

  async write(w: WriteInput): Promise<void> {
    const now = w.now ?? Date.now();
    const fail = this.failNext; this.failNext = null;
    await this.store('readwrite', async (os) => {
      const tx = os.transaction; const finished = done(tx);
      try {
        const owner = (await ask(os.get('owner'))) as Owner | undefined;
        const storedBase = await this.storedBaseId(os);
        if (!w.takeover) {
          if (storedBase !== w.expectBase) throw new SessionConflict('replaced');
          if (owner && owner.tab !== w.tab && now - owner.beat < STALE_MS) throw new SessionConflict('live');
        }
        os.put(w.state, slot(w.state.seq));
        if (w.base) {
          os.put(w.base, `base:${w.base.id}`);
          for (const k of await ask(os.getAllKeys())) if (typeof k === 'string' && ((k.startsWith('base:') && k !== `base:${w.base.id}`) || (k.startsWith('state:') && k !== slot(w.state.seq)))) os.delete(k);
        }
        os.put({ tab: w.tab, beat: now } satisfies Owner, 'owner');
        if (fail) { tx.abort(); throw fail; }
      } catch (e) { try { tx.abort(); } catch { /* already finished */ } await finished.catch(() => undefined); throw e; }
      await finished;
    });
  }

  private async storedBaseId(os: IDBObjectStore): Promise<string | null> {
    let best: SessionState | null = null;
    for (const k of ['state:0', 'state:1']) {
      const s = (await ask(os.get(k))) as SessionState | undefined;
      if (s && typeof s.seq === 'number' && (!best || s.seq > best.seq)) best = s;
    }
    return best?.baseId ?? null;
  }

  /** The newest state that is complete and consistent, with its base. */
  async read(): Promise<ReadResult> {
    return this.store('readonly', async (os) => {
      const states: SessionState[] = [];
      for (const k of ['state:0', 'state:1']) { const s = (await ask(os.get(k))) as SessionState | undefined; if (s !== undefined) states.push(s); }
      if (!states.length) return { kind: 'none' } as ReadResult;
      const owner = ((await ask(os.get('owner'))) as Owner | undefined) ?? null;
      let reason = 'onleesbaar';
      for (const s of states.filter((x) => x && typeof x === 'object').sort((a, b) => (b.seq ?? 0) - (a.seq ?? 0))) {
        const base = (await ask(os.get(`base:${s.baseId}`))) as SessionBase | undefined;
        const p = problem(base, s);
        if (!p) return { kind: 'ok', base: base!, state: s, owner } as ReadResult;
        reason = p;
      }
      return { kind: 'corrupt', reason } as ReadResult;
    }).catch((e) => ({ kind: 'corrupt', reason: (e as Error).message }) as ReadResult);
  }

  /** What is saved, without loading the (large) base. Null when nothing usable is saved. */
  async peek(tab: string): Promise<Summary | null> {
    try {
      return await this.store('readonly', async (os) => {
        const s = (await this.latest(os));
        if (!s) return null;
        const base = (await ask(os.get(`base:${s.baseId}`))) as SessionBase | undefined;
        if (problem(base, s)) return null;
        const owner = (await ask(os.get('owner'))) as Owner | undefined;
        const kinds = new Set(s.removed);
        const live = base!.items.filter((i) => !kinds.has(i.id));
        return {
          savedAt: s.savedAt, step: s.step, count: live.length, photos: live.filter((i) => i.kind === 'photo').length, videos: live.filter((i) => i.kind === 'video').length,
          folders: null, writer: s.writer, live: !!owner && owner.tab !== tab && Date.now() - owner.beat < STALE_MS,
        } satisfies Summary;
      });
    } catch { return null; }
  }
  private async latest(os: IDBObjectStore): Promise<SessionState | null> {
    let best: SessionState | null = null;
    for (const k of ['state:0', 'state:1']) {
      const s = (await ask(os.get(k))) as SessionState | undefined;
      if (s && typeof s.seq === 'number' && (!best || s.seq > best.seq)) best = s;
    }
    return best;
  }

  /** A sign of life. 'lost' when another tab has taken the sorting over. */
  async beat(tab: string, now = Date.now()): Promise<'ok' | 'lost'> {
    return this.store('readwrite', async (os) => {
      const finished = done(os.transaction);
      const owner = (await ask(os.get('owner'))) as Owner | undefined;
      if (owner && owner.tab !== tab && now - owner.beat < STALE_MS) { await finished.catch(() => undefined); return 'lost' as const; }
      if (owner?.tab === tab) os.put({ tab, beat: now }, 'owner');
      await finished;
      return owner && owner.tab !== tab ? 'lost' as const : 'ok' as const;
    });
  }

  async clear(): Promise<void> {
    await this.store('readwrite', (os) => { os.clear(); return done(os.transaction); });
  }

  // For tests only.
  async corruptForTest(key: string) { await this.store('readwrite', (os) => { os.put({ kapot: true }, key); return done(os.transaction); }); }
  async keysForTest() { return (await this.store('readonly', (os) => ask(os.getAllKeys()))).map(String).sort(); }
  failNextWriteForTest(e: Error) { this.failNext = e; }
}
