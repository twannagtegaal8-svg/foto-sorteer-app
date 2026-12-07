import { supportsFolderWrite } from '../../output/writeFolder';
import { analyzeAll } from '../../pipeline/analyze';
import { button, h } from '../dom';
import { icon } from '../icons';
import { nextQuestion } from '../people';
import { app, continueSorting, discardBatch, emit, go, rebuildEntries, removeItems } from '../store';
import { when } from '../when';
import { idbCache, trimCache } from '../../pipeline/cache';

const analysisCache = idbCache();
void trimCache();

async function readDir(dir: FileSystemDirectoryHandle, out: File[]) {
  for await (const [, handle] of (dir as unknown as { entries(): AsyncIterable<[string, FileSystemHandle]> }).entries()) {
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

export async function startAnalysis(files: File[]) {
  discardBatch();
  app.labeler.retry?.(); app.faces.retry?.(); // a model that failed last time gets another chance
  app.ctrl = new AbortController();
  app.skipped.clear();
  app.files = files;
  go('bezig');
  try {
    app.result = await analyzeAll(files, { labeler: app.labeler, faces: app.faces, memory: app.memory, cache: analysisCache }, {
      signal: app.ctrl.signal, onProgress: (d, t) => app.onProgress?.(d, t), onScreenshots: (n) => app.onScreenshots?.(n),
      onStage: (stage) => app.onStage?.(stage),
    });
  } catch (e) {
    const aborted = (e as Error).name === 'AbortError';
    go('kiezen', aborted
      ? { kind: 'info', text: 'Gestopt. Er is niets veranderd aan je bestanden.' }
      : { kind: 'error', text: `Het bekijken van je bestanden is mislukt: ${(e as Error).message}. Probeer het opnieuw.` });
    return;
  } finally { app.ctrl = null; app.files = []; }
  if (!app.result.items.length) {
    go('kiezen', { kind: 'warn', text: 'Ik vond geen foto’s of video’s. Kies bestanden van het type jpg, png, heic, mp4 of mov.' });
    return;
  }
  if (app.screenshotChoice === 'remove') removeItems([...app.result.screenshots]); // the person said yes while the photos were being looked at
  if (nextQuestion(app.result.faceGroups, app.skipped)) go('mensen');
  else { await rebuildEntries(); go('controleren'); }
}

/** Shown when the new photos are added to an earlier sorting. */
function continueBanner(): HTMLElement | null {
  const c = app.continueFrom;
  if (!c) return null;
  return h('div', { class: 'banner info', role: 'status' }, icon('info'),
    h('p', {}, `Je sorteert erbij in je sortering van ${when(c.savedAt)} (${c.count} bestanden). Foto’s die bij een map daarvan passen, komen er weer in.`),
    button('Toch los beginnen', () => { app.continueFrom = null; emit(); }, 'btn sm quiet'));
}

const exampleTree = () => h('ul', { class: 'ftree', 'aria-label': 'Voorbeeld van mappen' },
  h('li', {}, icon('folder'), 'Foto’s 2025',
    h('ul', {}, h('li', {}, icon('folderFill'), 'Foto’s Vakantie Spanje'), h('li', {}, icon('folderFill'), 'Foto’s Familie'), h('li', {}, icon('folderFill'), 'Foto’s Honden'))),
  h('li', {}, icon('folder'), 'Video’s 2025',
    h('ul', {}, h('li', {}, icon('folderFill'), 'Video’s Vakantie Spanje'), h('li', {}, icon('folderFill'), 'Video’s Verjaardag'))));

export async function stepKiezen(lead: HTMLElement[] = []): Promise<HTMLElement> {
  const input = h('input', { type: 'file', multiple: '', accept: 'image/*,video/*,.heic,.heif', hidden: '', 'aria-label': 'Kies foto’s en video’s' });
  input.addEventListener('change', () => { if (input.files?.length) void startAnalysis([...input.files]); });

  // While the person browses for files, the recognition models already start loading.
  const warm = () => { app.labeler.warm?.(); app.faces.warm?.(); };
  const drop = h('div', { class: 'drop' },
    h('div', { class: 'peek', 'aria-hidden': 'true' }, h('i', { class: 'shot s1' }), h('i', { class: 'shot s2' }), h('i', { class: 'shot s3' })),
    h('div', { class: 'front' },
    icon('upload', 'i big', 40),
    h('h2', {}, 'Sleep je foto’s en video’s hierheen'),
    h('p', {}, 'Of kies een hele map. Er is geen limiet op het aantal.'),
    h('div', { class: 'row center' },
      button('Bestanden kiezen', () => { warm(); input.click(); }, 'btn primary lg'),
      supportsFolderWrite() ? button('Map kiezen', async () => {
        warm();
        try {
          const dir = await (window as never as { showDirectoryPicker(): Promise<FileSystemDirectoryHandle> }).showDirectoryPicker();
          const files: File[] = []; await readDir(dir, files);
          if (files.length) void startAnalysis(files);
        } catch { /* picker dismissed */ }
      }, 'btn lg') : null)));
  drop.addEventListener('dragover', (e) => { e.preventDefault(); drop.classList.add('over'); warm(); });
  drop.addEventListener('dragleave', () => drop.classList.remove('over'));
  drop.addEventListener('drop', async (e) => {
    e.preventDefault(); drop.classList.remove('over');
    const files: File[] = [];
    const entries = [...(e.dataTransfer?.items ?? [])].map((i) => i.webkitGetAsEntry?.()).filter((x): x is FileSystemEntry => !!x);
    for (const en of entries) await readEntry(en, files);
    if (files.length) void startAnalysis(files);
  });

  const hero = h('section', { class: 'hero' },
      h('div', { class: 'floaters', 'aria-hidden': 'true' }, h('i', {}), h('i', {}), h('i', {}), h('i', {}), h('i', {}), h('i', {})),
      ...lead,
      continueBanner(),
      h('div', { class: 'hero-grid' },
        h('div', { class: 'hero-text' },
          h('h1', {}, 'Zet al je foto’s en video’s in mapjes.'),
          h('p', { class: 'lead' }, 'Mapjesmaker sorteert per jaar, per reis, per persoon en per onderwerp. Daarna bewaar je de mappen op je computer of harde schijf.'),
          h('p', { class: 'pill' }, icon('check'), 'Niets wordt geüpload. Alles gebeurt in je eigen browser.')),
        drop));
  // Sorted before? Offer to add the new photos to the latest sorting.
  const latest = app.continueFrom ? null : (await app.history.list().catch(() => []))[0];
  const resume = latest ? h('div', { class: 'suggest resume', role: 'status' }, icon('folderFill'),
    h('p', {}, h('b', {}, `Je hebt eerder gesorteerd (${when(latest.savedAt)}, ${latest.count} bestanden).`), ' Heb je nieuwe foto’s? Dan komen ze in dezelfde mappen.'),
    button('Erbij sorteren', () => continueSorting(latest), 'btn sm primary'),
    h('a', { class: 'btn sm', href: '#eerder' }, 'Bekijk eerdere')) : null;
  const page = h('div', {}, hero, resume,
    h('div', { class: 'two' },
      h('div', {}, h('h3', {}, 'Zo komen je mappen eruit te zien'), h('p', { class: 'muted' }, 'Dit is een voorbeeld hoe je mappen eruit komen te zien.'), exampleTree()),
      h('div', {}, h('h3', {}, 'Goed om te weten'),
        h('ul', { class: 'plain' },
          h('li', {}, 'Je originele bestanden blijven staan waar ze staan.'),
          h('li', {}, 'Je kunt de mappen eerst bekijken en aanpassen.'),
          h('li', {}, 'Mapjesmaker onthoudt wie familie is, zodat je het maar één keer hoeft te zeggen.')))),
    input);

  // The photos in the folder lean slightly towards the pointer.
  // At most one update per frame, and no layout reads while the pointer moves.
  let rect = hero.getBoundingClientRect(), frame = 0, px = 0, py = 0;
  const apply = () => {
    frame = 0;
    drop.style.setProperty('--mx', String(((px - rect.left) / rect.width - 0.5) * 2));
    drop.style.setProperty('--my', String(((py - rect.top) / rect.height - 0.5) * 2));
  };
  hero.addEventListener('pointerenter', () => { rect = hero.getBoundingClientRect(); });
  hero.addEventListener('pointermove', (e) => { px = e.clientX; py = e.clientY; if (!frame) frame = requestAnimationFrame(apply); });
  hero.addEventListener('pointerleave', () => { cancelAnimationFrame(frame); frame = 0; drop.style.setProperty('--mx', '0'); drop.style.setProperty('--my', '0'); });
  return page;
}
