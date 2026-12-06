import { previewCandidates, summarize, withBatch, type Sorting } from '../history/history';
import { app, fileMap, onDiscard } from './store';
import { tinyData } from './thumbs';

/** What the history already knows about the batch on screen, so saving it twice (folder, then zip) adds it only once. */
let current: { base: Sorting | null; id: string; handle?: FileSystemDirectoryHandle } | null = null;
onDiscard(() => { current = null; });
/** Whether the batch on screen has been saved (folder or zip). */
export const batchSaved = () => current !== null;

/**
 * Write the sorting that was just saved to the history: folders, counts and a few tiny previews.
 * Never throws: a browser that cannot store it (private window, full disk) just has no history.
 */
export async function recordSaved(mode: Sorting['mode'], handle?: FileSystemDirectoryHandle): Promise<Sorting | null> {
  try {
    if (!app.result || !app.entries.length) return null;
    current ??= { base: app.continueFrom, id: app.continueFrom?.id ?? crypto.randomUUID() };
    if (handle) current.handle = handle;
    const kinds = new Map(app.result.items.map((i) => [i.id, i.kind]));
    const files = fileMap();
    const previews = new Map<string, string>();
    for (const id of previewCandidates(app.entries, (x) => kinds.get(x) === 'photo')) {
      const file = files.get(id);
      const url = file ? await tinyData(file) : null;
      if (url) previews.set(id, url);
    }
    const sorting = withBatch(
      current.base,
      { folders: summarize(app.entries, previews), count: app.entries.length, mode, handle: current.handle },
      Date.now(), () => current!.id,
    );
    await app.history.save(sorting);
    return sorting;
  } catch { return null; }
}
