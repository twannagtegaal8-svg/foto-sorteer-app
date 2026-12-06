import type { PlanEntry } from '../types';
import { uniqueName } from '../plan/names';

export class WriteInterruptedError extends Error {
  constructor(message: string, public done: number) { super(message); this.name = 'WriteInterruptedError'; }
}

export function supportsFolderWrite(env: { showDirectoryPicker?: unknown; navigator?: { userAgent: string } } = globalThis as never): boolean {
  const mobile = /Android|iPhone|iPad|iPod|Mobi/i.test(env.navigator?.userAgent ?? '');
  return typeof env.showDirectoryPicker === 'function' && !mobile;
}

async function exists(dir: FileSystemDirectoryHandle, name: string): Promise<boolean> {
  try { await dir.getFileHandle(name); return true; }
  catch (e) { if ((e as DOMException).name === 'NotFoundError') return false; throw e; }
}

/** Copies files into dir/<dirs[0]>/<dirs[1]>/<fileName>. Never overwrites; sources are only read. */
export async function writeToFolder(
  root: FileSystemDirectoryHandle, entries: PlanEntry[], files: Map<string, File>,
  opts: { signal?: AbortSignal; onProgress?: (done: number, total: number) => void },
): Promise<void> {
  let done = 0;
  try {
    for (const e of entries) {
      opts.signal?.throwIfAborted();
      const src = files.get(e.itemId);
      if (!src) throw new Error(`Bronbestand ontbreekt: ${e.fileName}`);
      const top = await root.getDirectoryHandle(e.dirs[0], { create: true });
      const leaf = await top.getDirectoryHandle(e.dirs[1], { create: true });
      let name = e.fileName;
      if (await exists(leaf, name)) {
        const taken = new Set<string>();
        taken.add(name.toLowerCase());
        let candidate = uniqueName(name, taken);
        while (await exists(leaf, candidate)) candidate = uniqueName(name, taken);
        name = candidate;
      }
      const w = await (await leaf.getFileHandle(name, { create: true })).createWritable();
      await w.write(src);
      await w.close();
      done++;
      opts.onProgress?.(done, entries.length);
    }
  } catch (err) {
    const msg = (err as Error).name === 'AbortError' ? 'Gestopt door de gebruiker.' : (err as Error).message;
    throw new WriteInterruptedError(`${msg} (${done} van ${entries.length} bestanden geschreven)`, done);
  }
}
