import { h } from './dom';
import { loadThumb, thumbNow } from './thumbs';

export interface Peek { id: string; file: File; kind: 'photo' | 'video' }

/** Up to `max` files to show sticking out of a folder: photos first, they are the quickest to make a preview of. */
export function peeks(ids: readonly string[], files: ReadonlyMap<string, File>, kinds: ReadonlyMap<string, string>, max: number): Peek[] {
  const all = ids.flatMap((id) => {
    const file = files.get(id);
    return file ? [{ id, file, kind: kinds.get(id) === 'video' ? 'video' as const : 'photo' as const }] : [];
  });
  return [...all.filter((p) => p.kind === 'photo'), ...all.filter((p) => p.kind === 'video')].slice(0, max);
}

/** A small yellow folder with the person's own pictures peeking out. Decoration: the folder's name stands next to it. */
export function miniFolder(show: readonly Peek[]): HTMLElement {
  return h('span', { class: `mf n${show.length}`, 'aria-hidden': 'true' },
    h('span', { class: 'mf-in' },
      h('i', { class: 'mf-back' }),
      ...show.map((p) => {
        const ready = thumbNow(p.id);
        const img = h('img', { alt: '', draggable: 'false', ...(ready ? { src: ready } : {}) });
        if (!ready) void loadThumb(p.id, p.file, p.kind).then((url) => { if (url) img.src = url; });
        return img;
      }),
      h('i', { class: 'mf-front' })));
}
