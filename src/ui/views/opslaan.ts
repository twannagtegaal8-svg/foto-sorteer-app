import { supportsFolderWrite, writeToFolder, WriteInterruptedError } from '../../output/writeFolder';
import { writeZips } from '../../output/writeZip';
import { button, h } from '../dom';
import { confetti } from '../confetti';
import { icon } from '../icons';
import { app, fileMap, go, resetAll } from '../store';

export async function stepOpslaan(): Promise<HTMLElement> {
  const entries = app.entries, files = fileMap();
  const status = h('p', { role: 'status', 'aria-live': 'polite' });
  const fill = h('i', {});
  const bar = h('div', { class: 'bar', hidden: '' }, fill);
  const links = h('div', { class: 'links' });
  let ctrl: AbortController | null = null;
  const stop = button('Stoppen', () => ctrl?.abort(), 'btn');
  stop.hidden = true;
  const buttons: HTMLButtonElement[] = [];
  const busy = (on: boolean) => { bar.hidden = !on; stop.hidden = !on; buttons.forEach((b) => (b.disabled = on)); };
  const progress = (d: number) => { fill.style.width = `${Math.round((d / entries.length) * 100)}%`; status.textContent = `${d} van ${entries.length} bestanden klaar…`; };

  const toFolder = button('Kies een map en bewaar hier', async () => {
    let dir: FileSystemDirectoryHandle;
    try { dir = await (window as never as { showDirectoryPicker(o: object): Promise<FileSystemDirectoryHandle> }).showDirectoryPicker({ mode: 'readwrite' }); }
    catch { status.textContent = 'Er is geen map gekozen. Er is niets opgeslagen.'; return; }
    ctrl = new AbortController(); busy(true); links.replaceChildren();
    try {
      await writeToFolder(dir, entries, files, { signal: ctrl.signal, onProgress: progress });
      status.textContent = `Klaar. ${entries.length} bestanden staan in de gekozen map. Je originelen zijn niet aangeraakt.`;
      confetti(toFolder);
    } catch (e) {
      status.textContent = e instanceof WriteInterruptedError ? `Gestopt. ${e.message}` : `Bewaren is mislukt: ${(e as Error).message}`;
    } finally { busy(false); }
  }, 'btn primary');

  const toZip = button('Download als zipbestanden', async () => {
    ctrl = new AbortController(); busy(true); links.replaceChildren();
    try {
      for await (const z of writeZips(entries, files, progress)) {
        ctrl.signal.throwIfAborted();
        const url = URL.createObjectURL(z.blob);
        links.append(h('p', {}, h('a', { class: 'dl', href: url, download: z.name }, `Download ${z.name}`)));
      }
      status.textContent = 'Klaar. Kies hieronder elk zipbestand om het te bewaren en pak het daarna uit.';
      confetti(toZip);
    } catch (e) {
      status.textContent = (e as Error).name === 'AbortError' ? 'Gestopt.' : `Zippen is mislukt: ${(e as Error).message}`;
    } finally { busy(false); }
  }, supportsFolderWrite() ? 'btn' : 'btn primary');
  buttons.push(toFolder, toZip);

  const tree = new Map<string, Map<string, number>>();
  for (const e of entries) {
    const subs = tree.get(e.dirs[0]) ?? tree.set(e.dirs[0], new Map()).get(e.dirs[0])!;
    subs.set(e.dirs[1], (subs.get(e.dirs[1]) ?? 0) + 1);
  }
  const overview = h('ul', { class: 'ftree', 'aria-label': 'Mappen die worden aangemaakt' }, ...[...tree].sort(([a], [b]) => a.localeCompare(b, 'nl')).map(([top, subs]) =>
    h('li', {}, icon('folder'), top, h('ul', {}, ...[...subs].sort(([a], [b]) => a.localeCompare(b, 'nl')).map(([sub, n]) =>
      h('li', {}, icon('folderFill'), sub, h('span', { class: 'muted' }, ` (${n})`)))))));

  return h('div', {},
    h('h1', {}, 'Bewaar je mapjes'),
    h('p', { class: 'muted' }, `Mapjes kopieert ${entries.length} bestanden naar nieuwe mappen. Je originelen blijven staan waar ze staan, er wordt niets overschreven.${app.removed.size ? ` ${app.removed.size === 1 ? '1 bestand dat je hebt verwijderd wordt' : `${app.removed.size} bestanden die je hebt verwijderd worden`} niet meegenomen.` : ''}`),
    h('div', { class: 'row' }, ...(supportsFolderWrite() ? [toFolder] : []), toZip, stop),
    !supportsFolderWrite() ? h('p', { class: 'muted' }, 'Op deze telefoon of browser bewaar je de mappen als zipbestanden. Op een computer met Chrome of Edge kun je ze ook direct naar een map of harde schijf schrijven.') : null,
    bar, status, links,
    h('h3', { style: 'margin-top:1.6rem' }, 'Dit wordt aangemaakt'), overview,
    h('div', { class: 'row' }, button('Terug naar controleren', () => go('controleren'), 'btn'), button('Nieuwe foto’s sorteren', resetAll, 'btn quiet')));
}
