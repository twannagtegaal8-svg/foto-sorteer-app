import { supportsFolderWrite } from '../output/writeFolder';
import { button, h } from './dom';

async function readDir(dir: FileSystemDirectoryHandle, out: File[]) {
  for await (const [, handle] of dir.entries()) {
    if (handle.kind === 'file') out.push(await (handle as FileSystemFileHandle).getFile());
    else await readDir(handle as FileSystemDirectoryHandle, out);
  }
}

async function readEntry(entry: FileSystemEntry, out: File[]) {
  if (entry.isFile) out.push(await new Promise<File>((res, rej) => (entry as FileSystemFileEntry).file(res, rej)));
  else {
    const reader = (entry as FileSystemDirectoryEntry).createReader();
    for (;;) {
      const batch = await new Promise<FileSystemEntry[]>((res, rej) => reader.readEntries(res, rej));
      if (!batch.length) break;
      for (const e of batch) await readEntry(e, out);
    }
  }
}

export function importScreen(opts: {
  onFiles: (files: File[]) => void; onExportMemory: () => void; onImportMemory: (file: File) => void; notice?: string;
}): HTMLElement {
  const input = h('input', { type: 'file', multiple: '', accept: 'image/*,video/*,.heic,.heif', hidden: '' });
  input.addEventListener('change', () => { if (input.files?.length) opts.onFiles([...input.files]); });
  const memInput = h('input', { type: 'file', accept: 'application/json,.json', hidden: '' });
  memInput.addEventListener('change', () => { if (memInput.files?.[0]) opts.onImportMemory(memInput.files[0]); });

  const drop = h('div', { class: 'drop' }, 'Sleep je foto’s en video’s of een hele map hierheen');
  drop.addEventListener('dragover', (e) => { e.preventDefault(); drop.classList.add('over'); });
  drop.addEventListener('dragleave', () => drop.classList.remove('over'));
  drop.addEventListener('drop', async (e) => {
    e.preventDefault(); drop.classList.remove('over');
    const files: File[] = [];
    const entries = [...(e.dataTransfer?.items ?? [])].map((i) => i.webkitGetAsEntry?.()).filter((x): x is FileSystemEntry => !!x);
    for (const en of entries) await readEntry(en, files);
    if (files.length) opts.onFiles(files);
  });

  return h('section', {},
    h('h1', {}, 'Foto’s sorteren'),
    h('p', {}, 'Kies je foto’s en video’s. De app sorteert ze zelf in mapjes. Alles gebeurt op dit apparaat; niets wordt geüpload.'),
    opts.notice ? h('p', { class: 'notice' }, opts.notice) : null,
    drop,
    h('div', { class: 'row' },
      supportsFolderWrite() ? button('Kies een map…', async () => {
        const dir = await (window as never as { showDirectoryPicker(): Promise<FileSystemDirectoryHandle> }).showDirectoryPicker();
        const files: File[] = []; await readDir(dir, files); if (files.length) opts.onFiles(files);
      }, 'primary') : null,
      button('Kies foto’s en video’s…', () => input.click(), supportsFolderWrite() ? '' : 'primary'),
    ),
    h('details', {}, h('summary', {}, 'Geheugen (herkende personen)'),
      h('p', {}, 'Wat de app geleerd heeft staat alleen op dit apparaat. Neem het mee naar een ander apparaat met exporteren en importeren.'),
      h('div', { class: 'row' }, button('Geheugen exporteren', opts.onExportMemory), button('Geheugen importeren…', () => memInput.click()))),
    input, memInput,
  );
}
