import { h } from './dom';
import { icon } from './icons';
import { heicFallback } from './thumbs';

export interface LightboxItem { itemId: string; fileName: string; kind: 'photo' | 'video'; file: File }
export interface LightboxOptions {
  /** The files currently in the folder, recomputed after every move. */
  list: () => LightboxItem[];
  folders?: () => string[];
  folderName?: () => string;
  move?: (itemId: string, category: string) => void;
  /** Only look: no "move to another folder" bar. */
  readonly?: boolean;
  /** Take the file out of the sorting. */
  remove?: (itemId: string) => void;
  startAt: number;
}

/** Full-size viewer for the files in a folder, with previous/next and "move to another folder". */
export function openLightbox(o: LightboxOptions) {
  let index = o.startAt;
  let url: string | null = null;
  const dlg = h('dialog', { class: 'lightbox', 'aria-label': 'Foto bekijken' });
  const stage = h('div', { class: 'lb-stage' });
  const title = h('span', { class: 'lb-title' });
  const where = h('span', { class: 'lb-where muted' });
  const input = h('input', { type: 'text', list: 'lb-folders', placeholder: 'Naam van een map', 'aria-label': 'Verplaats naar map' });
  const options = h('datalist', { id: 'lb-folders' });
  const status = h('span', { class: 'lb-status muted', role: 'status' });

  const clear = () => { if (url) URL.revokeObjectURL(url); url = null; };
  const close = () => { clear(); dlg.close(); dlg.remove(); document.removeEventListener('keydown', onKey); window.removeEventListener('hashchange', close); };

  function show() {
    const list = o.list();
    if (!list.length) { close(); return; }
    index = Math.max(0, Math.min(index, list.length - 1));
    const item = list[index];
    clear();
    url = URL.createObjectURL(item.file);
    const media = item.kind === 'video'
      ? h('video', { src: url, controls: '', playsinline: '' })
      : h('img', { src: url, alt: item.fileName });
    const fail = () => stage.replaceChildren(h('p', { class: 'lb-fail' }, 'Je browser kan dit bestand niet laten zien. Het wordt wel gewoon bewaard.'));
    if (media instanceof HTMLImageElement) heicFallback(media, item.file, (u) => { if (url) URL.revokeObjectURL(url); url = u; }, fail);
    else media.addEventListener('error', fail);
    stage.replaceChildren(media);
    title.textContent = item.fileName;
    where.textContent = o.readonly ? `${index + 1} van ${list.length}` : `${index + 1} van ${list.length} in ${o.folderName?.() ?? ''}`;
    options.replaceChildren(...(o.folders?.() ?? []).map((f) => h('option', { value: f })));
    input.value = '';
    status.textContent = '';
  }

  const step = (d: number) => { const n = o.list().length; if (n) { index = (index + d + n) % n; show(); } };
  function onKey(e: KeyboardEvent) {
    if (e.target instanceof HTMLInputElement || e.target instanceof HTMLVideoElement || e.altKey || e.ctrlKey || e.metaKey) return;
    if (e.key === 'ArrowLeft') step(-1);
    else if (e.key === 'ArrowRight') step(1);
  }

  const doMove = (e: Event) => {
    e.preventDefault();
    const name = input.value.trim();
    const item = o.list()[index];
    if (!name || !item) return;
    o.move?.(item.itemId, name);
    show(); // the file left this folder, so the next one slides into its place
    status.textContent = `Verplaatst naar ${name}.`;
  };

  const del = h('button', { class: 'btn danger', type: 'button', title: 'Haal deze foto uit de sortering. Je origineel blijft staan.' }, 'Niet meenemen');
  del.addEventListener('click', () => {
    const item = o.list()[index];
    if (!item || !o.remove) return;
    o.remove(item.itemId);
    show();
    status.textContent = 'Uit de sortering gehaald.';
  });
  del.hidden = !o.remove;
  const form = h('form', { class: 'lb-move' }, input, options, h('button', { class: 'btn primary', type: 'submit' }, 'Verplaats'));
  form.addEventListener('submit', doMove);
  const closeBtn = h('button', { class: 'lb-close', type: 'button', 'aria-label': 'Sluiten' }, icon('close', 'i', 22));
  closeBtn.addEventListener('click', close);
  const prev = h('button', { class: 'lb-nav prev', type: 'button', 'aria-label': 'Vorige' }, icon('prev', 'i', 28));
  const next = h('button', { class: 'lb-nav next', type: 'button', 'aria-label': 'Volgende' }, icon('next', 'i', 28));
  prev.addEventListener('click', () => step(-1));
  next.addEventListener('click', () => step(1));

  dlg.append(
    h('div', { class: 'lb-bar' }, h('div', {}, title, where), closeBtn),
    h('div', { class: 'lb-main' }, prev, stage, next),
    ...(o.readonly ? [] : [h('div', { class: 'lb-foot' }, h('label', {}, 'Verplaats naar'), form, del, status)]));
  dlg.addEventListener('cancel', (e) => { e.preventDefault(); close(); });
  dlg.addEventListener('click', (e) => { if (e.target === dlg) close(); });
  document.addEventListener('keydown', onKey);
  window.addEventListener('hashchange', close); // the back button must not leave the viewer hanging over another page
  // On a phone: swipe for the next or previous one.
  let from: number | null = null;
  stage.addEventListener('pointerdown', (e) => { from = e.pointerType === 'touch' && !(e.target instanceof HTMLVideoElement) ? e.clientX : null; });
  stage.addEventListener('pointerup', (e) => { if (from !== null && Math.abs(e.clientX - from) > 50) step(e.clientX < from ? 1 : -1); from = null; });
  document.body.append(dlg);
  dlg.showModal();
  show();
}
