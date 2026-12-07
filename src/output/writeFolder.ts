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

const same = (a: ArrayBuffer, b: ArrayBuffer) => {
  const x = new Uint8Array(a), y = new Uint8Array(b);
  if (x.length !== y.length) return false;
  for (let i = 0; i < x.length; i++) if (x[i] !== y[i]) return false;
  return true;
};

/** Same size, same start and same end: this photo was copied here before (so saving the same photos twice adds nothing). */
export async function sameFile(a: Blob, b: Blob): Promise<boolean> {
  if (a.size !== b.size) return false;
  const n = Math.min(64 * 1024, a.size);
  const parts = await Promise.all([a.slice(0, n), b.slice(0, n), a.slice(a.size - n), b.slice(b.size - n)].map((x) => x.arrayBuffer()));
  return same(parts[0], parts[1]) && same(parts[2], parts[3]);
}

/**
 * Copies files into dir/<dirs[0]>/<dirs[1]>/<fileName>. Never overwrites; sources are only read. A file that is already
 * there (same name and same content) is skipped, a different one with the same name gets (2), (3)…
 */
export async function writeToFolder(
  root: FileSystemDirectoryHandle, entries: PlanEntry[], files: Map<string, File>,
  opts: { signal?: AbortSignal; onProgress?: (done: number, total: number) => void },
): Promise<{ written: number; skipped: number }> {
  let done = 0, skipped = 0;
  try {
    for (const e of entries) {
      opts.signal?.throwIfAborted();
      const src = files.get(e.itemId);
      if (!src) throw new Error(`Bronbestand ontbreekt: ${e.fileName}`);
      const top = await root.getDirectoryHandle(e.dirs[0], { create: true });
      const leaf = await top.getDirectoryHandle(e.dirs[1], { create: true });
      let name = e.fileName, already = false;
      const taken = new Set<string>([name.toLowerCase()]);
      while (await exists(leaf, name)) {
        if (await sameFile(await (await leaf.getFileHandle(name)).getFile(), src)) { already = true; break; }
        name = uniqueName(e.fileName, taken);
      }
      if (already) skipped++;
      else {
        const w = await (await leaf.getFileHandle(name, { create: true })).createWritable();
        await w.write(src);
        await w.close();
      }
      done++;
      opts.onProgress?.(done, entries.length);
    }
    return { written: done - skipped, skipped };
  } catch (err) {
    const msg = (err as Error).name === 'AbortError' ? 'Gestopt door de gebruiker.' : (err as Error).message;
    throw new WriteInterruptedError(`${msg} (${done} van ${entries.length} bestanden geschreven)`, done);
  }
}
