import { supportsFolderWrite } from '../../output/writeFolder';
import { analyzeAll } from '../../pipeline/analyze';
import { deviceLanes, isPhone } from '../../ai/pool';
import { saveHint } from '../device';
import { button, h } from '../dom';
import { icon } from '../icons';
import { nextQuestion } from '../people';
import { app, beginRun, continueSorting, discardBatch, emit, go, rebuildEntries, removeItems } from '../store';
import { askConfirm } from '../confirm';
import { beforeNewRun, session } from '../session';
import { resumeCard } from './hervatten';
import { whenShort } from '../when';
import { when } from '../when';
import { plural } from '../words';
import { startScene } from './startScene';
import { idbCache, trimCache } from '../../pipeline/cache';

const analysisCache = idbCache();
void trimCache();

/** How many files of a folder are opened at the same time: one by one costs seconds per thousand files, all at once floods the browser. */
const READ_AHEAD = 24;
export async function readDir(dir: FileSystemDirectoryHandle, out: File[]) {
  const handles: FileSystemHandle[] = [];
  for await (const [, handle] of (dir as unknown as { entries(): AsyncIterable<[string, FileSystemHandle]> }).entries()) handles.push(handle);
  for (let i = 0; i < handles.length; i += READ_AHEAD) {
    const got = await Promise.all(handles.slice(i, i + READ_AHEAD).map(async (handle) => {
      if (handle.kind !== 'file') { const inner: File[] = []; await readDir(handle as FileSystemDirectoryHandle, inner); return inner; }
      try { return [await (handle as FileSystemFileHandle).getFile()]; }
      catch { return []; } // moved or deleted while the folder was being read: the rest still gets sorted
    }));
    for (const files of got) for (const f of files) out.push(f); // no spread: a subfolder can hold more files than a call can take as arguments
  }
}
async function readEntry(entry: FileSystemEntry, out: File[]) {
  if (entry.isFile) { try { out.push(await new Promise<File>((res, rej) => (entry as FileSystemFileEntry).file(res, rej))); } catch { /* gone while dropping: skip it */ } }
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
  // A sorting that was saved along the way is only replaced when the person says so.
  if (session.saved && !(await beforeNewRun((s) => askConfirm({
    title: 'Nieuwe sortering starten?',
    text: `Je hebt nog een bewaarde sortering (${plural(s.count, 'bestand', 'bestanden')}, bewaard ${whenShort(s.savedAt)}). Een nieuwe sortering vervangt die.${s.live ? ' Hij staat nu open in een ander tabblad; dat tabblad kan daarna niets meer bewaren.' : ''} Wil je juist verder met de bewaarde? Kies dan “Annuleren” en daarna “Kies dezelfde foto’s”.`,
    cancel: 'Annuleren', ok: 'Nieuwe sortering starten',
  })))) return;
  discardBatch();
  app.labeler.retry?.(); app.faces.retry?.(); // a model that failed last time gets another chance
  const run = beginRun();
  app.skipped.clear();
  app.files = files;
  go('bezig');
  let result: Awaited<ReturnType<typeof analyzeAll>>;
  try {
    result = await analyzeAll(files, { labeler: app.labeler, faces: app.faces, memory: app.memory, cache: analysisCache }, {
      parallel: deviceLanes().files, signal: run.ctrl.signal, onProgress: (d, t) => app.onProgress?.(d, t), onScreenshots: (n) => app.onScreenshots?.(n),
      onStage: (stage) => app.onStage?.(stage),
    });
    if (!run.current()) return; // reset while the last step was finishing: do not bring the old results back
  } catch (e) {
    if (!run.current()) return; // reset or replaced by a newer run: the screen belongs to that one now
    const aborted = (e as Error).name === 'AbortError';
    if (!aborted) app.lastError = { name: (e as Error).name, message: (e as Error).message };
    go('kiezen', aborted
      ? { kind: 'info', text: 'Gestopt. Er is niets veranderd aan je bestanden.' }
      : { kind: 'error', text: `Het bekijken van je bestanden is mislukt: ${(e as Error).message}. Probeer het opnieuw.` });
    return;
  } finally { run.finish(); }
  app.result = result;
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
    h('p', {}, `Je sorteert erbij in je sortering van ${when(c.savedAt)} (${plural(c.count, 'bestand', 'bestanden')}). Foto’s die bij een map daarvan passen, komen er weer in.`),
    button('Toch los beginnen', () => { app.continueFrom = null; emit(); }, 'btn sm quiet'));
}

const LOOSE = ['IMG_4821.JPG', 'VID_20250719_184412.mp4', 'Screenshot_2025-03-02.png', 'IMG-20250814-WA0007.jpg', 'DSC01934.JPG', 'IMG_4822.JPG', '20241225_193055.heic', 'IMG_0007 (2).jpg'];

/** Left: how a photo library usually looks. Right: what comes out. */
function beforeAfter(): HTMLElement {
  let row = 0; // the folders appear one after another, as if they are being made
  const at = () => ({ style: `--i:${row++}` });
  const folder = (name: string) => h('li', at(), icon('folderFill'), name);
  const section = h('section', { class: 'beforeafter' },
    h('div', {}, h('h2', {}, 'Nu staat het zo'),
      h('ul', { class: 'loose', 'aria-label': 'Losse bestanden door elkaar' }, ...LOOSE.map((n) => h('li', {}, n)))),
    h('div', {}, h('h2', {}, 'Straks staat het zo'),
      h('ul', { class: 'ftree', 'aria-label': 'Voorbeeld van mappen' },
        h('li', at(), icon('folder'), 'Foto’s 2025', h('ul', {}, folder('Foto’s Vakantie Spanje'), folder('Foto’s Familie'), folder('Foto’s Hond'), folder('Foto’s Eten'))),
        h('li', at(), icon('folder'), 'Video’s 2025', h('ul', {}, folder('Video’s Vakantie Spanje'), folder('Video’s Verjaardag'))))));
  if (typeof IntersectionObserver !== 'undefined') {
    section.classList.add('wait');
    const seen = new IntersectionObserver(([entry]) => {
      if (entry.isIntersecting) { section.classList.remove('wait'); seen.disconnect(); }
    }, { threshold: .35 });
    seen.observe(section);
  }
  return section;
}

export async function stepKiezen(lead: HTMLElement[] = []): Promise<HTMLElement> {
  const input = h('input', { type: 'file', multiple: '', accept: 'image/*,video/*,.heic,.heif', hidden: '', 'aria-label': 'Kies foto’s en video’s' });
  input.addEventListener('change', () => { if (input.files?.length) void startAnalysis([...input.files]); });

  // While the person browses for files, the recognition models already start loading.
  const warm = () => { app.labeler.warm?.(); app.faces.warm?.(); };
  const choose = h('div', { class: 'row choose' },
    button('Kies je foto’s', () => { warm(); input.click(); }, 'btn primary lg'),
    supportsFolderWrite() ? button('Kies een map', async () => {
      warm();
      try {
        const dir = await (window as never as { showDirectoryPicker(): Promise<FileSystemDirectoryHandle> }).showDirectoryPicker();
        const files: File[] = []; await readDir(dir, files);
        if (files.length) void startAnalysis(files);
      } catch (e) {
        if ((e as Error).name !== 'AbortError') go('kiezen', { kind: 'error', text: 'Die map kon niet gelezen worden. Staan de bestanden alleen in de cloud, zet ze dan eerst op je computer, of kies de foto’s zelf.' });
      }
    }, 'btn lg') : null);

  // One obvious place to start: a big empty folder you can click anywhere, or drop photos on.
  const upload = h('div', { class: 'upload' },
    h('div', { class: 'upload-in' },
      h('h2', {}, icon('upload', 'i', 26), 'Zet hier je foto’s'),
      choose,
      h('p', { class: 'drophint' }, 'Of sleep ze in dit vak. Zoveel als je wilt.')));
  upload.addEventListener('click', (e) => { if (!(e.target as Element).closest('button')) { warm(); input.click(); } });

  const hero = h('section', { class: 'hero' },
      ...lead,
      continueBanner(),
      resumeCard(async (dir) => { const out: File[] = []; await readDir(dir, out); return out; }),
      h('div', { class: 'hero-grid' },
        h('div', { class: 'hero-text' },
          h('h1', {}, ...['Van schoenendoos ', 'naar mapjes.'].map((t) => h('span', { class: 'line' }, h('span', {}, t)))),
          h('p', { class: 'lead' }, 'Mapjesmaker zet je foto’s en video’s per jaar, reis, persoon en onderwerp in mappen. Die bewaar je op je computer of harde schijf.'),
          upload,
          h('p', { class: 'safe' }, icon('check'), 'Niets wordt geüpload. Alles gebeurt in je eigen browser.'),
          h('p', { class: 'safe' }, icon('check'), saveHint({ folder: supportsFolderWrite(), phone: isPhone() }))),
        startScene()));
  hero.addEventListener('dragover', (e) => { e.preventDefault(); hero.classList.add('over'); warm(); });
  hero.addEventListener('dragleave', (e) => { if (!hero.contains(e.relatedTarget as Node | null)) hero.classList.remove('over'); });
  hero.addEventListener('drop', async (e) => {
    e.preventDefault(); hero.classList.remove('over');
    const files: File[] = [];
    const entries = [...(e.dataTransfer?.items ?? [])].map((i) => i.webkitGetAsEntry?.()).filter((x): x is FileSystemEntry => !!x);
    try {
      for (const en of entries) await readEntry(en, files);
    } catch {
      go('kiezen', { kind: 'error', text: 'Niet alles kon gelezen worden. Staan de bestanden alleen in de cloud, zet ze dan eerst op je computer, of kies de foto’s zelf.' });
      return;
    }
    if (files.length) void startAnalysis(files);
  });
  // Sorted before? Offer to add the new photos to the latest sorting.
  const latest = app.continueFrom ? null : (await app.history.list().catch(() => []))[0];
  const resume = latest ? h('div', { class: 'suggest resume', role: 'status' }, icon('folderFill'),
    h('p', {}, h('b', {}, `Je hebt eerder gesorteerd (${when(latest.savedAt)}, ${plural(latest.count, 'bestand', 'bestanden')}).`), ' Heb je nieuwe foto’s? Dan komen ze in dezelfde mappen.'),
    button('Erbij sorteren', () => continueSorting(latest), 'btn sm primary'),
    h('a', { class: 'btn sm', href: '#eerder' }, 'Bekijk eerdere')) : null;
  const page = h('div', {}, hero, resume,
    h('ol', { class: 'flow', 'aria-label': 'Zo werkt het' },
      h('li', {}, h('h3', {}, 'Kies je foto’s'), h('p', {}, 'Een map of een hele stapel. Niets wordt geüpload.')),
      h('li', {}, h('h3', {}, 'Mapjesmaker sorteert'), h('p', {}, 'Op datum, plek, persoon en onderwerp. Jij zegt eenmalig wie wie is.')),
      h('li', {}, h('h3', {}, 'Jij bekijkt en bewaart'), h('p', {}, 'Verplaats wat niet klopt en bewaar de mappen op je computer.'))),
    beforeAfter(),
    h('ul', { class: 'facts' },
      h('li', {}, h('b', {}, 'Je originelen blijven staan.'), ' Mapjesmaker maakt kopieën en verandert niets.'),
      h('li', {}, h('b', {}, 'Jij hebt het laatste woord.'), ' Je bekijkt de mappen en past ze aan voordat je bewaart.'),
      h('li', {}, h('b', {}, 'Familie zeg je één keer.'), ' Mapjesmaker onthoudt wie wie is.')),
    input);
  return page;
}
