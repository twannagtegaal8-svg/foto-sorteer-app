import { Zip, ZipPassThrough } from 'fflate';
import type { PlanEntry } from '../types';

export const MAX_PART_BYTES = 500 * 1024 * 1024;
/** A phone has far less room: smaller zip files, so the browser does not run out of memory. */
export const PHONE_PART_BYTES = 200 * 1024 * 1024;

/** Zip only stores dates from 1980 to 2099; a file without a real date gets the current time instead of failing the whole export. */
const MIN_ZIP = Date.UTC(1980, 0, 2), MAX_ZIP = Date.UTC(2099, 11, 30);
export const zipDate = (t: number): number => (Number.isFinite(t) && t >= MIN_ZIP && t <= MAX_ZIP ? t : Date.now());

/** One zip per top-level folder (split into "deel N" past the size limit). Media is stored, not recompressed. */
export async function* writeZips(
  entries: PlanEntry[], files: Map<string, File>,
  onProgress?: (done: number, total: number) => void, maxPartBytes = MAX_PART_BYTES, signal?: AbortSignal,
): AsyncGenerator<{ name: string; blob: Blob }> {
  const byTop = new Map<string, PlanEntry[]>();
  for (const e of entries) (byTop.get(e.dirs[0]) ?? byTop.set(e.dirs[0], []).get(e.dirs[0])!).push(e);
  let done = 0;

  for (const [top, group] of byTop) {
    let part = 1, chunks: Uint8Array[] = [], size = 0, zip = newZip();
    function newZip() {
      chunks = []; size = 0;
      return new Zip((err, chunk) => { if (err) throw err; chunks.push(chunk); size += chunk.length; });
    }
    const finish = () => {
      zip.end();
      const name = part === 1 ? `${top}.zip` : `${top} deel ${part}.zip`;
      part++;
      return { name, blob: new Blob(chunks as BlobPart[], { type: 'application/zip' }) };
    };
    let count = 0;
    for (const e of group) {
      signal?.throwIfAborted();
      const src = files.get(e.itemId);
      if (!src) throw new Error(`Bronbestand ontbreekt: ${e.fileName}`);
      if (count > 0 && size + src.size > maxPartBytes) { yield finish(); zip = newZip(); count = 0; }
      const f = new ZipPassThrough(`${e.dirs[0]}/${e.dirs[1]}/${e.fileName}`);
      f.mtime = zipDate(src.lastModified);
      zip.add(f);
      const reader = src.stream().getReader();
      for (;;) {
        const { done: end, value } = await reader.read();
        if (end) { f.push(new Uint8Array(0), true); break; }
        f.push(value);
      }
      count++;
      done++;
      onProgress?.(done, entries.length);
    }
    yield finish();
  }
}
