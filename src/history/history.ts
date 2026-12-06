import { createStore, del, entries, get, set, type UseStore } from 'idb-keyval';
import type { PlanEntry } from '../types';

/** Preview pictures kept per folder: enough to recognise it, small enough to store hundreds of sortings. */
export const MAX_THUMBS = 3;

export interface HistoryFolder {
  dirs: [string, string];
  count: number;
  /** Tiny JPEG data URLs of a few photos in the folder. */
  thumbs: string[];
}

/** One earlier sorting: what Mapjesmaker made, not the files themselves (those are in the folder the person saved to). */
export interface Sorting {
  id: string;
  savedAt: number;
  count: number;
  mode: 'map' | 'zip';
  /** Name of the folder the person saved into, when they saved to a folder. */
  folderName?: string;
  /** Kept so a later sorting can be saved into the same place again (the browser asks permission again). */
  handle?: FileSystemDirectoryHandle;
  folders: HistoryFolder[];
}

const key = (dirs: readonly string[]) => dirs.join('/');
const byDirs = (a: HistoryFolder, b: HistoryFolder) =>
  a.dirs[0].localeCompare(b.dirs[0], 'nl') || a.dirs[1].localeCompare(b.dirs[1], 'nl');

/** The folders (with counts and previews) that a set of planned files makes. */
export function summarize(plan: readonly PlanEntry[], thumbs: ReadonlyMap<string, string> = new Map()): HistoryFolder[] {
  const folders = new Map<string, HistoryFolder>();
  for (const e of plan) {
    const f = folders.get(key(e.dirs)) ?? folders.set(key(e.dirs), { dirs: [...e.dirs], count: 0, thumbs: [] }).get(key(e.dirs))!;
    f.count++;
    const t = thumbs.get(e.itemId);
    if (t && f.thumbs.length < MAX_THUMBS) f.thumbs.push(t);
  }
  return [...folders.values()].sort(byDirs);
}

/** Per folder, the first photos worth making a preview of (videos are skipped). */
export function previewCandidates(plan: readonly PlanEntry[], isPhoto: (id: string) => boolean): string[] {
  const per = new Map<string, number>();
  const out: string[] = [];
  for (const e of plan) {
    if (!isPhoto(e.itemId)) continue;
    const n = per.get(key(e.dirs)) ?? 0;
    if (n < MAX_THUMBS) { per.set(key(e.dirs), n + 1); out.push(e.itemId); }
  }
  return out;
}

/** Add the folders of a new batch to those of an earlier sorting. Counts add up; the older previews stay first. */
export function mergeFolders(old: readonly HistoryFolder[], added: readonly HistoryFolder[]): HistoryFolder[] {
  const folders = new Map<string, HistoryFolder>(old.map((f) => [key(f.dirs), { ...f, thumbs: [...f.thumbs] }]));
  for (const a of added) {
    const f = folders.get(key(a.dirs));
    if (!f) { folders.set(key(a.dirs), { ...a, thumbs: [...a.thumbs] }); continue; }
    f.count += a.count;
    for (const t of a.thumbs) if (f.thumbs.length < MAX_THUMBS) f.thumbs.push(t);
  }
  return [...folders.values()].sort(byDirs);
}

/** Folder paths ("Foto's 2025/Foto's Honden") an earlier sorting contains: new photos that fit these go back in them. */
export const knownDirs = (s: Pick<Sorting, 'folders'>): Set<string> => new Set(s.folders.map((f) => key(f.dirs)));

/** The folder names an earlier sorting used, without the Foto's/Video's prefix, to offer when moving a photo. */
export function folderNames(s: Pick<Sorting, 'folders'>): string[] {
  return [...new Set(s.folders.map((f) => f.dirs[1].replace(/^(Foto's|Video's) /, '')))];
}

/** The sorting after another batch was saved into it (or a first record when there was none). */
export function withBatch(
  base: Sorting | null, batch: { folders: HistoryFolder[]; count: number; mode: Sorting['mode']; handle?: FileSystemDirectoryHandle },
  now = Date.now(), newId: () => string = () => crypto.randomUUID(),
): Sorting {
  const handle = batch.handle ?? base?.handle;
  return {
    id: base?.id ?? newId(),
    savedAt: now,
    count: (base?.count ?? 0) + batch.count,
    mode: batch.mode,
    ...(batch.mode === 'map' && batch.handle ? { folderName: batch.handle.name } : base?.folderName ? { folderName: base.folderName } : {}),
    ...(handle ? { handle } : {}),
    folders: base ? mergeFolders(base.folders, batch.folders) : batch.folders,
  };
}

/** Earlier sortings, kept on this device in the browser's own storage. */
export class HistoryStore {
  private store: UseStore;
  constructor(dbName = 'foto-sorteer-geheugen-historie') { this.store = createStore(dbName, 'sorteringen'); }
  /** Newest first. */
  async list(): Promise<Sorting[]> {
    return (await entries<string, Sorting>(this.store)).map(([, v]) => v).filter((s) => s && Array.isArray(s.folders)).sort((a, b) => b.savedAt - a.savedAt);
  }
  async get(id: string): Promise<Sorting | undefined> { return get<Sorting>(id, this.store); }
  async save(s: Sorting): Promise<void> { await set(s.id, s, this.store); }
  async remove(id: string): Promise<void> { await del(id, this.store); }
}
