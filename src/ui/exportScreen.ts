import { supportsFolderWrite, writeToFolder, WriteInterruptedError } from '../output/writeFolder';
import { writeZips } from '../output/writeZip';
import type { PlanEntry } from '../types';
import { button, h } from './dom';

export function exportScreen(opts: { entries: PlanEntry[]; files: Map<string, File>; onRestart: () => void }): HTMLElement {
  const status = h('p', { class: 'status', role: 'status' });
  const bar = h('progress', { value: 0, max: opts.entries.length, hidden: '' });
  const links = h('div', { class: 'links' });
  let ctrl: AbortController | null = null;
  const cancel = button('Stoppen', () => ctrl?.abort());
  cancel.hidden = true;
  const progress = (d: number) => { bar.value = d; status.textContent = `${d} van ${opts.entries.length} klaar…`; };
  const busy = (on: boolean) => { bar.hidden = !on; cancel.hidden = !on; };

  const toFolder = button('Kies doelmap en opslaan', async () => {
    let dir: FileSystemDirectoryHandle;
    try { dir = await (window as never as { showDirectoryPicker(o: object): Promise<FileSystemDirectoryHandle> }).showDirectoryPicker({ mode: 'readwrite' }); }
    catch { status.textContent = 'Geen map gekozen. Er is niets opgeslagen.'; return; }
    ctrl = new AbortController(); busy(true);
    try {
      await writeToFolder(dir, opts.entries, opts.files, { signal: ctrl.signal, onProgress: progress });
      status.textContent = `Klaar: ${opts.entries.length} bestanden opgeslagen. Je originelen zijn niet aangeraakt.`;
    } catch (e) {
      status.textContent = e instanceof WriteInterruptedError ? `Gestopt. ${e.message}` : `Opslaan mislukt: ${(e as Error).message}`;
    } finally { busy(false); }
  }, 'primary');

  const toZip = button('Download als zipbestanden', async () => {
    ctrl = new AbortController(); busy(true); links.replaceChildren();
    try {
      for await (const z of writeZips(opts.entries, opts.files, progress)) {
        ctrl.signal.throwIfAborted();
        const url = URL.createObjectURL(z.blob);
        links.append(h('p', {}, h('a', { href: url, download: z.name, class: 'download' }, `Download ${z.name}`)));
      }
      status.textContent = 'Klaar. Tik op elke link om het zipbestand te bewaren.';
    } catch (e) {
      status.textContent = (e as Error).name === 'AbortError' ? 'Gestopt.' : `Zippen mislukt: ${(e as Error).message}`;
    } finally { busy(false); }
  }, supportsFolderWrite() ? '' : 'primary');

  return h('section', {}, h('h2', {}, 'Opslaan'),
    h('p', {}, `${opts.entries.length} bestanden worden gekopieerd. Je originelen blijven staan waar ze staan.`),
    h('div', { class: 'row' }, supportsFolderWrite() ? toFolder : null, toZip, cancel),
    bar, status, links,
    h('div', { class: 'row' }, button('Opnieuw beginnen', opts.onRestart)));
}
