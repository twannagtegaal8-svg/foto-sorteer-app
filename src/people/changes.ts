import type { PersonRecord } from '../types';
import type { MemoryStore } from './memory';

/** Everyone Mapjesmaker knows at one moment, by id. People are few, so a whole copy is cheap. */
export type Snapshot = Map<string, PersonRecord>;
/** What a change did: the people just before and just after it. Enough to take back exactly that change. */
export interface Change { before: Snapshot; after: Snapshot }

export async function snapshot(memory: MemoryStore): Promise<Snapshot> {
  return new Map((await memory.load()).map((p) => [p.id, structuredClone(p)]));
}

const same = (a: PersonRecord | undefined, b: PersonRecord | undefined) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);

/** The people a change touched: changed, added or gone. */
export function touched(before: Snapshot, after: Snapshot): string[] {
  return [...new Set([...before.keys(), ...after.keys()])].filter((id) => !same(before.get(id), after.get(id)));
}

/**
 * Take a change back, and only that change. A person who was edited somewhere else since then is left as is
 * (and reported), so nothing the person did later is overwritten. If a write fails, what was already put back is
 * undone again and the error is passed on: it is all or nothing.
 */
export async function revert(memory: MemoryStore, change: Change): Promise<{ restored: string[]; conflicts: string[] }> {
  const now = await snapshot(memory);
  const restored: string[] = [], conflicts: string[] = [];
  const done: string[] = [];
  const put = async (id: string, to: PersonRecord | undefined) => { if (to) await memory.save(to); else await memory.remove(id); };
  try {
    for (const id of touched(change.before, change.after)) {
      if (!same(now.get(id), change.after.get(id))) { conflicts.push(id); continue; }
      await put(id, change.before.get(id));
      done.push(id); restored.push(id);
    }
  } catch (e) {
    for (const id of done) await put(id, change.after.get(id)).catch(() => undefined);
    throw e;
  }
  return { restored, conflicts };
}
