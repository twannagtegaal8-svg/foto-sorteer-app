import { supportsFolderWrite, writeToFolder, WriteInterruptedError } from '../../output/writeFolder';
import { MAX_PART_BYTES, PHONE_PART_BYTES, writeZips } from '../../output/writeZip';
import { button, h } from '../dom';
import { confetti } from '../confetti';
import { icon } from '../icons';
import { app, continueSorting, fileMap, go, onDiscard, resetAll } from '../store';
import { afterSave as sessionSaved } from '../session';
import type { Sorting } from '../../history/history';
import { batchSaved, recordSaved } from '../saved';
import { askConfirm } from '../confirm';
import { when } from '../when';
import { miniFolder, peeks } from '../miniFolder';
import { plural } from '../words';
import type { PlanEntry } from '../../types';

/** Download links of the zip files made for this batch; freed when the batch is left. */
const zipUrls: string[] = [];
/** The save screen of the current folders: kept so another tab and back does not lose progress or download links. */
let shown: { entries: PlanEntry[]; el: HTMLElement } | null = null;
onDiscard(() => { zipUrls.forEach((u) => URL.revokeObjectURL(u)); zipUrls.length = 0; shown = null; });
const onPhone = () => /Android|iPhone|iPad|iPod|Mobi/i.test(navigator.userAgent);

export async function stepOpslaan(): Promise<HTMLElement> {
  if (shown && shown.entries === app.entries) return shown.el;
  const entries = app.entries, files = fileMap();
  const status = h('p', { role: 'status', 'aria-live': 'polite' });
  const fill = h('i', {});
  const bar = h('div', { class: 'bar', hidden: '' }, fill);
  const links = h('div', { class: 'links' });
  /** The moment it is done: say what was tidied and let the pictures slide into their folders. */
  const celebrate = () => {
    title.textContent = `Opgeruimd: ${plural(entries.length, 'bestand', 'bestanden')} in ${plural(folderCount, 'map', 'mappen')}.`;
    title.classList.add('saved');
    overview.classList.add('done');
  };
  /** After saving: one click to add more photos to what was just saved. */
  const afterSave = (mode: 'map' | 'zip') => (s: Sorting | null) => {
    if (!s) return;
    void sessionSaved(); // it is on disk now: the work file is not needed anymore
    status.textContent += ' Je vindt deze sortering terug onder Eerder.';
    // Saved as zips the downloads still have to be clicked, so adding more photos is the lesser step.
    links.append(h('p', {}, button('Nog foto’s erbij sorteren', () => continueSorting(s), mode === 'zip' ? 'btn' : 'btn primary')));
  };
  let ctrl: AbortController | null = null;
  const stop = button('Stoppen', () => ctrl?.abort(), 'btn');
  stop.hidden = true;
  const buttons: HTMLButtonElement[] = [];
  const busy = (on: boolean) => { bar.hidden = !on; stop.hidden = !on; buttons.forEach((b) => (b.disabled = on)); };
  const progress = (d: number) => { fill.style.width = `${Math.round((d / entries.length) * 100)}%`; status.textContent = `${d} van ${plural(entries.length, 'bestand', 'bestanden')} klaar…`; };

  /** Copy everything into dir (folders that exist already are filled up, nothing is overwritten) and remember it in the history. */
  const saveInto = async (dir: FileSystemDirectoryHandle, from: HTMLElement) => {
    ctrl = new AbortController(); busy(true); links.replaceChildren();
    try {
      const { written, skipped } = await writeToFolder(dir, entries, files, { signal: ctrl.signal, onProgress: progress });
      status.textContent = skipped
        ? `Klaar. ${plural(written, 'bestand', 'bestanden')} gekopieerd, ${skipped} ${skipped === 1 ? 'stond er al en is' : 'stonden er al en zijn'} overgeslagen. Je originelen zijn niet aangeraakt.`
        : `Klaar. ${plural(entries.length, 'bestand staat', 'bestanden staan')} in de gekozen map. Je originelen zijn niet aangeraakt.`;
      celebrate();
      confetti(from);
      void recordSaved('map', dir).then(afterSave('map'));
    } catch (e) {
      app.lastError = { name: (e as Error).name, message: (e as Error).message };
      status.textContent = e instanceof WriteInterruptedError ? `Gestopt. ${e.message}` : `Bewaren is mislukt: ${(e as Error).message}`;
    } finally { busy(false); }
  };

  // Added to an earlier sorting that was saved in a folder: offer that same folder again (the browser asks permission once more).
  const before = app.continueFrom?.handle;
  const sameFolder = before && supportsFolderWrite() ? button(`Bewaar in dezelfde map als de vorige keer (${before.name})`, async () => {
    try {
      const perm = await (before as unknown as { requestPermission(o: object): Promise<string> }).requestPermission({ mode: 'readwrite' });
      if (perm !== 'granted') { status.textContent = 'Mapjesmaker mocht niet in die map schrijven. Kies de map opnieuw met de andere knop.'; return; }
    } catch { status.textContent = 'Die map is niet meer te openen. Kies de map opnieuw met de andere knop.'; return; }
    await saveInto(before, sameFolder!);
  }, 'btn primary') : null;

  const toFolder = button(sameFolder ? 'Kies een andere map' : 'Kies een map en bewaar hier', async () => {
    let dir: FileSystemDirectoryHandle;
    try { dir = await (window as never as { showDirectoryPicker(o: object): Promise<FileSystemDirectoryHandle> }).showDirectoryPicker({ mode: 'readwrite' }); }
    catch { status.textContent = 'Er is geen map gekozen. Er is niets opgeslagen.'; return; }
    await saveInto(dir, toFolder);
  }, sameFolder ? 'btn' : 'btn primary');

  const toZip = button('Download als zipbestanden', async () => {
    ctrl = new AbortController(); busy(true); links.replaceChildren();
    try {
      for await (const z of writeZips(entries, files, progress, onPhone() ? PHONE_PART_BYTES : MAX_PART_BYTES, ctrl.signal)) {
        ctrl.signal.throwIfAborted();
        const url = URL.createObjectURL(z.blob); zipUrls.push(url);
        links.append(h('p', {}, h('a', { class: 'dl', href: url, download: z.name }, `Download ${z.name}`)));
      }
      status.textContent = 'Klaar. Kies hieronder elk zipbestand om het te bewaren en pak het daarna uit.';
      celebrate();
      confetti(toZip);
      void recordSaved('zip').then(afterSave('zip'));
    } catch (e) {
      if ((e as Error).name !== 'AbortError') app.lastError = { name: (e as Error).name, message: (e as Error).message };
      status.textContent = (e as Error).name === 'AbortError' ? 'Gestopt.' : `Zippen is mislukt: ${(e as Error).message}`;
    } finally { busy(false); }
  }, supportsFolderWrite() ? 'btn' : 'btn primary');
  // Leaving or starting over halfway through a save would cut it off, so those wait too.
  const back = button('Terug naar controleren', () => go('controleren'), 'btn');
  const anew = button('Nieuwe foto’s sorteren', async () => {
    // Not saved yet: the folders would be gone, so ask first.
    if (!batchSaved() && !(await askConfirm({ title: 'Opnieuw beginnen?', text: 'Je sortering is nog niet bewaard en gaat dan verloren. Je bestanden zelf blijven ongemoeid.', cancel: 'Annuleren', ok: 'Opnieuw beginnen' }))) return;
    resetAll();
  }, 'btn quiet');
  buttons.push(...(sameFolder ? [sameFolder] : []), toFolder, toZip, back, anew);

  const tree = new Map<string, Map<string, string[]>>();
  for (const e of entries) {
    const subs = tree.get(e.dirs[0]) ?? tree.set(e.dirs[0], new Map()).get(e.dirs[0])!;
    (subs.get(e.dirs[1]) ?? subs.set(e.dirs[1], []).get(e.dirs[1])!).push(e.itemId);
  }
  const kinds = new Map(app.result!.items.map((i) => [i.id, i.kind]));
  const folderCount = [...tree.values()].reduce((n, subs) => n + subs.size, 0);
  let nth = 0;
  const overview = h('div', { class: 'shelves' }, ...[...tree].sort(([a], [b]) => a.localeCompare(b, 'nl')).map(([top, subs]) =>
    h('section', {}, h('h3', {}, top),
      h('ul', { class: 'shelf', 'aria-label': `Mappen in ${top}` }, ...[...subs].sort(([a], [b]) => a.localeCompare(b, 'nl')).map(([sub, ids]) =>
        h('li', { style: `--k:${Math.min(nth++, 16)}` }, miniFolder(peeks(ids, files, kinds, 3)),
          h('b', {}, sub), h('span', { class: 'muted' }, `${ids.length} ${ids.length === 1 ? 'bestand' : 'bestanden'}`)))))));
  const title = h('h1', {}, 'Bewaar je mapjes');

  const card = h('div', { class: 'card' },
    h('p', {}, `Mapjesmaker kopieert ${plural(entries.length, 'bestand', 'bestanden')} naar nieuwe mappen. Je originelen blijven staan waar ze staan, er wordt niets overschreven.${app.removed.size ? ` ${app.removed.size === 1 ? '1 bestand dat je hebt verwijderd wordt' : `${app.removed.size} bestanden die je hebt verwijderd worden`} niet meegenomen.` : ''}`),
    app.continueFrom ? h('p', { class: 'muted' }, `Dit wordt toegevoegd aan je sortering van ${when(app.continueFrom.savedAt)}. Mappen die er al zijn worden aangevuld, niets wordt overschreven.`) : null,
    h('div', { class: 'row' }, ...(sameFolder ? [sameFolder] : []), ...(supportsFolderWrite() ? [toFolder] : []), toZip, stop),
    !supportsFolderWrite() ? h('p', { class: 'muted' }, 'Op deze telefoon of browser bewaar je de mappen als zipbestanden. Op een computer met Chrome of Edge kun je ze ook direct naar een map of harde schijf schrijven.') : null,
    bar, status, links);
  const el = h('div', { class: 'page' }, title, card, overview, h('div', { class: 'row end' }, back, anew));
  shown = { entries: app.entries, el };
  return el;
}
