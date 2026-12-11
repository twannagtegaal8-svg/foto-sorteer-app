import type { PlanEntry } from '../../types';
import { attention } from '../attention';
import { askConfirm } from '../confirm';
import { button, h } from '../dom';
import { bareCategory, byTaken, categoryOptions, folderOrder, rangeIds, renameCategory } from '../edits';
import { backOnePerson } from '../correction';
import { discardSaved } from '../session';
import { icon } from '../icons';
import { openLightbox } from '../lightbox';
import { startDuel } from './duel';
import { banner } from '../shell';
import { storageBlocked } from '../../people/keep';
import { findDiscoveries, learnFrom, type Suggestion } from '../learning';
import { app, discardBatch, useUnknownYear, earlierFolderNames, emit, fileMap, go, liveScreenshots, moveItems, onDiscard, removeItems, restoreItems } from '../store';
import { flyTo } from '../fly';
import { loadThumb, thumbNow } from '../thumbs';
import { homeCard } from './homeCard';
import { miniFolder, peeks } from '../miniFolder';
import { ensurePlaces } from '../../places/lookup';
import { plural as count } from '../words';

const PAGE = 120;
const DRAG = 'application/x-mapjes-ids';
const keyOf = (e: PlanEntry) => `${e.dirs[0]}/${e.dirs[1]}`;

/** What the folder view remembers between renders. */
const view = { visible: [] as string[], anchor: null as string | null, dir: null as string | null, selected: new Set<string>(), shown: PAGE, renaming: false, swap: false, bump: null as string | null, suggest: null as Suggestion | null, passed: new Set<string>(), undo: null as string[] | null, attentionOpen: undefined as boolean | undefined };
onDiscard(() => { view.visible = []; view.anchor = null; view.undo = null; view.passed.clear(); view.suggest = null; view.dir = null; view.selected.clear(); view.shown = PAGE; view.renaming = false; view.attentionOpen = undefined; });

/** Ctrl/Cmd+A selects every file in the open folder, Escape clears the selection. */
document.addEventListener('keydown', (ev) => {
  if (app.step !== 'controleren' || !app.result || (location.hash && location.hash !== '#sorteren')) return;
  const t = ev.target instanceof Element ? ev.target : null;
  if (t?.closest('input:not([type=checkbox]), textarea, select') || document.querySelector('dialog.lightbox[open]')) return;
  if ((ev.ctrlKey || ev.metaKey) && ev.key.toLowerCase() === 'a' && view.visible.length) {
    ev.preventDefault(); view.visible.forEach((id) => view.selected.add(id)); emit();
  } else if (ev.key === 'Escape' && view.selected.size) { view.selected.clear(); emit(); }
});

/** Year folders in reading order: photos before videos, newest year first, unknown year last. */
function topOrder(a: string, b: string): number {
  const [ka, ya] = [a.startsWith('Foto') ? 0 : 1, parseInt(a.replace(/\D+/g, ''), 10)];
  const [kb, yb] = [b.startsWith('Foto') ? 0 : 1, parseInt(b.replace(/\D+/g, ''), 10)];
  return ka - kb || (Number.isNaN(ya) ? 1 : 0) - (Number.isNaN(yb) ? 1 : 0) || yb - ya;
}

/** Open the folder holding this file the next time the folders are drawn. */
export function showFolderOf(itemId: string) {
  const e = app.entries.find((x) => x.itemId === itemId);
  if (e) { view.dir = keyOf(e); view.selected.clear(); view.shown = PAGE; view.renaming = false; }
}

export async function stepControleren(): Promise<HTMLElement> {
  await ensurePlaces();
  const had = document.activeElement?.closest('.review') ? document.activeElement : null;
  const mark = had ? { tag: had.tagName, label: had.getAttribute('aria-label'), text: had.textContent } : null;
  // Redrawing must not jump the folder list back to the start: note where it was.
  const before = document.querySelector('.fm-side');
  const scrolled = before ? { top: before.scrollTop, left: before.scrollLeft } : null;
  const entries = app.entries;
  const files = fileMap();
  const kind = new Map(app.result!.items.map((i) => [i.id, i.kind]));
  const taken = new Map(app.result!.items.map((i) => [i.id, i.takenAt]));
  /** The files of the open folder in the order they were taken. The lightbox uses the same order as the grid. */
  const inFolder = () => byTaken(app.entries.filter((x) => keyOf(x) === view.dir).map((x) => ({ ...x, takenAt: taken.get(x.itemId) ?? null })));
  const photos = entries.filter((e) => kind.get(e.itemId) === 'photo').length;
  const videos = entries.length - photos;
  const w = app.result!.warnings;

  const byTop = new Map<string, Map<string, PlanEntry[]>>();
  for (const e of entries) {
    const subs = byTop.get(e.dirs[0]) ?? byTop.set(e.dirs[0], new Map()).get(e.dirs[0])!;
    (subs.get(e.dirs[1]) ?? subs.set(e.dirs[1], []).get(e.dirs[1])!).push(e);
  }
  const tops = [...byTop].sort(([a], [b]) => topOrder(a, b));
  const folderCount = tops.reduce((n, [, s]) => n + s.size, 0);
  const allCats = categoryOptions(entries, [...(await app.memory.loadCategories()).map((c) => c.name), ...earlierFolderNames()]);

  const exists = (k: string | null) => !!k && entries.some((e) => keyOf(e) === k);
  if (!exists(view.dir)) {
    const [top, subs] = tops[0] ?? ['', new Map()];
    const first = [...subs.keys()].sort(folderOrder)[0];
    view.dir = first ? `${top}/${first}` : null;
    view.selected.clear(); view.shown = PAGE; view.renaming = false;
  }
  const list = inFolder();
  view.visible = list.map((e) => e.itemId);
  const [curTop, curSub] = list.length ? list[0].dirs : ['', ''];
  const curBare = curSub ? bareCategory(curSub) : '';
  for (const id of [...view.selected]) if (!list.some((e) => e.itemId === id)) view.selected.delete(id);
  // Inside Overig, Mapjesmaker looks for photos that resemble each other and offers them a folder of their own.
  const discovered = curBare === 'Overig' ? findDiscoveries().find((g) => !view.passed.has(g[0])) ?? null : null;
  const discoveredIds = new Set(discovered ?? []);

  const select = (dir: string) => { view.swap = true; view.dir = dir; view.selected.clear(); view.shown = PAGE; view.renaming = false; emit(); };
  /** The person moved photos by hand: remember it, let Mapjesmaker learn what the folder looks like, then redraw. */
  const moved = async (ids: string[], category: string) => {
    moveItems(ids, category);
    const landed = app.entries.find((x) => x.itemId === ids[0]);
    view.bump = landed ? keyOf(landed) : null;
    view.suggest = await learnFrom(ids, category);
  };

  /** Take files out of the sorting; the person can undo it right below. */
  const takeOut = (ids: string[]) => {
    const gone = removeItems(ids);
    view.undo = gone.length ? gone : null;
    view.selected.clear();
    emit();
  };
  const left = liveScreenshots();
  /** A few small previews, so it is clear which files the question is about. */
  const shotPreviews = () => {
    const strip = h('div', { class: 'shot-strip', 'aria-hidden': 'true' });
    for (const id of left.slice(0, 4)) {
      const f = files.get(id);
      if (!f) continue;
      const box = h('span', { class: 'shot-thumb' });
      strip.append(box);
      void loadThumb(id, f, 'photo').then((url) => { if (url) box.append(h('img', { src: url, alt: '', loading: 'lazy' })); else box.classList.add('none'); });
    }
    if (left.length > 4) strip.append(h('span', { class: 'shot-more' }, `+${left.length - 4}`));
    return strip;
  };
  const shotBar = app.screenshotChoice !== 'keep' && left.length ? h('div', { class: 'suggest shots', role: 'status' }, icon('info'),
    h('p', {}, h('b', {}, left.length === 1 ? 'Dit is 1 screenshot. Wil je hem weglaten?' : `Dit zijn ${left.length} screenshots. Wil je ze weglaten?`),
      ' Ze staan in ‘Schermafbeeldingen’. Weglaten betekent dat ze niet in de nieuwe mappen komen. Je originelen blijven staan.'),
    shotPreviews(),
    button(left.length === 1 ? 'Laat hem weg' : 'Laat ze weg', () => takeOut(left), 'btn sm danger'),
    button(left.length === 1 ? 'Bewaar hem' : 'Bewaar ze', () => { app.screenshotChoice = 'keep'; emit(); }, 'btn sm')) : null;
  const undoBar = view.undo ? h('div', { class: 'suggest', role: 'status' }, icon('info'),
    h('p', {}, h('b', {}, view.undo.length === 1 ? '1 bestand uit de sortering gehaald.' : `${view.undo.length} bestanden uit de sortering gehaald.`),
      ' Ze komen niet in de nieuwe mappen. Je originelen blijven staan.'),
    button('Ongedaan maken', async () => { const ids = view.undo!; view.undo = null; await restoreItems(ids); emit(); }, 'btn sm primary'),
    button('Oké', () => { view.undo = null; emit(); }, 'btn sm')) : null;

  const sidebarBump = view.bump; view.bump = null;
  const sidebar = h('nav', { class: 'fm-side', 'aria-label': 'Mappen' }, ...tops.map(([top, subs]) =>
    h('div', { class: 'side-top' },
      h('div', { class: 'side-head' }, icon('folder'), h('span', {}, top), h('span', { class: 'n' }, String([...subs.values()].reduce((n, l) => n + l.length, 0)))),
      h('ul', {}, ...[...subs].sort(([a], [b]) => folderOrder(a, b)).map(([sub, l]) => {
        const k = `${top}/${sub}`;
        const b = h('button', { type: 'button', class: `side-item${k === sidebarBump ? ' bump' : ''}`, ...(k === view.dir ? { 'aria-current': 'true' } : {}) },
          miniFolder(peeks(l.map((x) => x.itemId), files, kind, 1)), h('span', { class: 'nm' }, sub), h('span', { class: 'n' }, String(l.length)));
        b.addEventListener('click', () => select(k));
        // Drop photos on a folder to move them there.
        b.addEventListener('dragover', (e) => { if (e.dataTransfer?.types.includes(DRAG)) { e.preventDefault(); b.classList.add('drop-on'); } });
        b.addEventListener('dragleave', () => b.classList.remove('drop-on'));
        b.addEventListener('drop', async (e) => {
          e.preventDefault(); b.classList.remove('drop-on');
          const ids: string[] = JSON.parse(e.dataTransfer?.getData(DRAG) || '[]');
          if (!ids.length || k === view.dir) return;
          const tiles = ids.map((id) => document.querySelector(`.tile[data-id="${id}"]`)).filter((t): t is Element => !!t);
          await flyTo(tiles, b); // the photos hop into the folder before the list redraws
          await moved(ids, bareCategory(sub));
          view.selected.clear(); emit();
        });
        return h('li', {}, b);
      })))));

  if (scrolled) requestAnimationFrame(() => { sidebar.scrollTop = scrolled.top; sidebar.scrollLeft = scrolled.left; });

  // ---- folder header: path, rename, select all
  const rename = h('form', { class: 'rename', hidden: view.renaming ? undefined : '' });
  const nameInput = h('input', { type: 'text', value: curBare, required: '', 'aria-label': 'Nieuwe naam van de map' });
  rename.append(nameInput, h('button', { class: 'btn sm primary', type: 'submit' }, 'Opslaan'),
    button('Annuleren', () => { view.renaming = false; emit(); }, 'btn sm'));
  rename.addEventListener('submit', async (e) => {
    e.preventDefault();
    const n = nameInput.value.trim();
    view.renaming = false;
    if (n && n !== curBare) {
      const anchor = list[0].itemId;
      const inFolder = app.entries.filter((x) => bareCategory(x.dirs[1]) === curBare).map((x) => x.itemId);
      app.entries = renameCategory(app.entries, curBare, n);
      for (const id of inFolder) app.moves.set(id, n);
      const landed = app.entries.find((x) => x.itemId === anchor);
      if (landed) view.dir = keyOf(landed);
      // Renaming "Overig" says nothing about what the photos look like, so only other folders teach Mapjesmaker.
      if (curBare !== 'Overig') view.suggest = await learnFrom(inFolder, n);
      else await app.memory.addCategory(n);
    }
    emit();
  });

  const allSelected = list.length > 0 && list.every((e) => view.selected.has(e.itemId));
  const head = h('div', { class: 'fm-head' },
    h('div', { class: 'path' },
      h('h2', {}, h('span', { class: 'muted' }, `${curTop} / `), curSub),
      h('p', { class: 'muted' }, `${count(list.length, 'bestand', 'bestanden')}. Zo komt deze map op je computer te staan.`)),
    h('div', { class: 'head-actions' },
      button('Naam wijzigen', () => { view.renaming = true; emit(); }, 'btn sm'),
      // Also on a folder with only a few photos: the duel page then offers a bigger choice (a year, or this subject across years).
      ...(photos >= 4 ? [button('Foto-duel', () => {
        const year = curTop.match(/\d{4}/)?.[0];
        startDuel(`in ${curBare}${year ? ` (${year})` : ''}`, list.filter((e) => kind.get(e.itemId) !== 'video').map((e) => e.itemId), '#sorteren');
      }, 'btn sm')] : []),
      button(allSelected ? 'Selectie wissen' : 'Alles selecteren', () => {
        if (allSelected) view.selected.clear(); else list.forEach((e) => view.selected.add(e.itemId));
        emit();
      }, 'btn sm')));

  // ---- move bar (only while something is selected)
  const moveInput = h('input', { type: 'text', list: 'cats', placeholder: 'Naam van een map', required: '', 'aria-label': 'Verplaats naar map' });
  const moveBar = h('form', { class: 'movebar', hidden: view.selected.size ? undefined : '' },
    h('b', {}, count(view.selected.size, 'bestand geselecteerd', 'bestanden geselecteerd')),
    moveInput, h('datalist', { id: 'cats' }, ...allCats.map((c) => h('option', { value: c }))),
    h('button', { class: 'btn sm primary', type: 'submit' }, 'Verplaats'),
    button('Niet meenemen', () => takeOut([...view.selected]), 'btn sm danger'));
  moveBar.addEventListener('submit', async (e) => {
    e.preventDefault();
    const name = moveInput.value.trim();
    if (!name) return;
    await moved([...view.selected], name);
    view.selected.clear();
    emit();
  });

  // ---- photo grid
  const io = new IntersectionObserver((hits) => {
    for (const hit of hits) {
      if (!hit.isIntersecting) continue;
      io.unobserve(hit.target);
      const el = hit.target as HTMLElement;
      const id = el.dataset.id!, f = files.get(id);
      if (!f) continue;
      void loadThumb(id, f, kind.get(id) === 'video' ? 'video' : 'photo').then((url) => {
        const img = el.querySelector('img');
        if (url && img) { img.src = url; el.classList.add('has-img'); }
      });
    }
  }, { rootMargin: '300px' });

  const grid = h('ul', { class: view.swap ? 'grid swap' : 'grid' });
  view.swap = false;
  list.slice(0, view.shown).forEach((e, i) => {
    const isVideo = kind.get(e.itemId) === 'video';
    const ext = (e.fileName.split('.').pop() ?? '').slice(0, 5).toUpperCase();
    const on = view.selected.has(e.itemId);
    const cached = thumbNow(e.itemId);
    const open = h('button', { class: 'tile-open', type: 'button', 'aria-label': `${e.fileName} bekijken` },
      h('img', { alt: '', draggable: 'false', ...(cached ? { src: cached } : {}) }),
      h('span', { class: 'ph' }, isVideo ? icon('video', 'i', 22) : icon('image', 'i', 22), h('small', {}, ext)),
      isVideo ? h('span', { class: 'badge' }, icon('video', 'i', 14)) : null);
    open.addEventListener('click', () => openLightbox({
      startAt: i,
      list: () => inFolder().map((x) => ({
        itemId: x.itemId, fileName: x.fileName, kind: kind.get(x.itemId) === 'video' ? 'video' as const : 'photo' as const, file: files.get(x.itemId)!,
      })),
      folders: () => categoryOptions(app.entries, earlierFolderNames()),
      folderName: () => curSub,
      move: async (id, cat) => { await moved([id], cat); emit(); },
      remove: (id) => { view.undo = [...(view.undo ?? []), ...removeItems([id])]; emit(); },
    }));
    const tick = h('input', { class: 'tick', type: 'checkbox', 'aria-label': `Selecteer ${e.fileName}`, ...(on ? { checked: '' } : {}) });
    // Shift-click selects everything from the last ticked file up to this one.
    tick.addEventListener('click', (ev) => {
      if (ev.shiftKey && view.anchor && view.anchor !== e.itemId) rangeIds(view.visible, view.anchor, e.itemId).forEach((id) => view.selected.add(id));
      else if (tick.checked) view.selected.add(e.itemId); else view.selected.delete(e.itemId);
      view.anchor = e.itemId; emit();
    });
    const li = h('li', { class: `tile${on ? ' on' : ''}${cached ? ' has-img' : ''}${discoveredIds.has(e.itemId) ? ' hint' : ''}`, 'data-id': e.itemId, style: `--i:${Math.min(i, 24)}` },
      open, tick, h('span', { class: 'cap' }, e.takenAt ? `${e.fileName} · ${e.takenAt.toLocaleDateString('nl-NL', { day: 'numeric', month: 'short', year: 'numeric' })}` : e.fileName));
    li.draggable = true;
    li.addEventListener('dragstart', (ev) => {
      const ids = view.selected.has(e.itemId) ? [...view.selected] : [e.itemId];
      ev.dataTransfer?.setData(DRAG, JSON.stringify(ids));
      if (ev.dataTransfer) ev.dataTransfer.effectAllowed = 'move';
      li.classList.add('dragging');
    });
    li.addEventListener('dragend', () => li.classList.remove('dragging'));
    grid.append(li);
    if (!cached) io.observe(li);
  });
  const sug = view.suggest;
  const liveIds = new Set(entries.map((e) => e.itemId));
  const sugIds = sug ? sug.ids.filter((id) => liveIds.has(id) && !app.moves.has(id)) : [];
  const dismissSuggest = () => { view.suggest = null; emit(); };
  const suggestBar = sug ? h('div', { class: 'suggest', role: 'status' }, icon('info'),
    h('p', {}, h('b', {}, `Mapjesmaker onthoudt hoe ‘${sug.category}’ eruitziet`), ' en bewaart dat voor de volgende keer.',
      sugIds.length ? ` Er ${sugIds.length === 1 ? 'is nog 1 foto' : `zijn nog ${sugIds.length} foto’s`} die erop lijken.` : ''),
    ...(sugIds.length ? [
      button(sugIds.length === 1 ? 'Verplaats die ook' : 'Verplaats ze ook', async () => {
        await moved(sugIds, sug.category); view.suggest = null; emit();
      }, 'btn sm primary'),
      button('Laat maar', dismissSuggest, 'btn sm')] : [button('Oké', dismissSuggest, 'btn sm')])) : null;
  const nameNew = h('input', { type: 'text', list: 'cats', placeholder: 'Naam van de map', required: '', 'aria-label': 'Naam van de nieuwe map' });
  const discoverBar = discovered ? h('form', { class: 'suggest discover', role: 'status' }, icon('info'),
    h('p', {}, h('b', {}, `Mapjesmaker ziet ${discovered.length} foto’s in Overig die op elkaar lijken`), ' (gestippeld omlijnd). Geef ze een naam en ze krijgen samen een eigen map.'),
    nameNew,
    h('button', { class: 'btn sm primary', type: 'submit' }, 'Map maken'),
    button('Laat maar', () => { view.passed.add(discovered[0]); emit(); }, 'btn sm')) : null;
  discoverBar?.addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const name = nameNew.value.trim();
    if (!name) return;
    await moved(discovered!, name);
    emit();
  });
  const more = list.length > view.shown
    ? button(`Toon meer (nog ${list.length - view.shown})`, () => { view.shown += PAGE; emit(); }, 'btn')
    : null;

  // What still needs a look: files Mapjesmaker could not place sit in Overig.
  const overigKey = tops.map(([top, subs]) => [...subs.keys()].filter((sub) => bareCategory(sub) === 'Overig').map((sub) => `${top}/${sub}`)).flat().find((k) => k !== view.dir);
  const overigN = overigKey ? entries.filter((e) => keyOf(e) === overigKey).length : 0;
  const overigBar = overigKey && overigN >= 3 ? h('div', { class: 'suggest', role: 'status' }, icon('info'),
    h('p', {}, h('b', {}, `${count(overigN, 'bestand', 'bestanden')} in ${overigKey.replace('/', ' / ')}`), ' kon Mapjesmaker nergens bij zetten. Kijk ze even na: je kunt ze verplaatsen of een eigen map geven.'),
    button('Bekijk deze map', () => select(overigKey), 'btn sm')) : null;

  const warnings: HTMLElement[] = [];
  if (storageBlocked()) warnings.push(banner('info', 'Deze browser laat Mapjesmaker niets bewaren (bijvoorbeeld in een privévenster). Wat je over mensen en mappen invult, is weg als je de website sluit.'));
  if (w.contentOff) warnings.push(banner('warn', 'Het herkennen van onderwerpen (strand, eten, auto’s…) kwam niet op gang of haperde te vaak. Bestanden die niet herkend zijn, staan in Overig. Probeer het later opnieuw met een goede internetverbinding.'));
  if (w.facesOff) warnings.push(banner('warn', 'Het herkennen van gezichten kwam niet op gang of haperde te vaak, dus familie en vrienden zijn niet (allemaal) apart gezet. Probeer het later opnieuw met een goede internetverbinding.'));
  if (w.dateFromFile) warnings.push(banner('info', `${count(w.dateFromFile, 'bestand heeft', 'bestanden hebben')} geen opnamedatum. Ze staan in het jaar waarin het bestand voor het laatst is gewijzigd; dat kan het jaar zijn waarin je ze hebt gekopieerd.`,
    button('Zet ze in Onbekend jaar', () => { void useUnknownYear(); }, 'btn sm')));
  if (w.undecodable) warnings.push(banner('info', `${count(w.undecodable, 'bestand kon', 'bestanden konden')} niet bekeken worden door je browser (bijvoorbeeld HEIC van een iPhone). Ze zijn wel gesorteerd op datum en plaats, maar hebben hier geen voorbeeld.`));

  const page = h('div', { class: 'review' },
    h('div', { class: 'review-top' },
      h('div', {},
        h('h1', {}, 'Controleer de mappen'),
        h('p', {}, `${count(photos, 'foto', 'foto’s')} en ${count(videos, 'video', 'video’s')} in ${count(folderCount, 'map', 'mappen')}. Er verandert nog niets op je schijf.`),
        h('p', { class: 'muted hint' },
          h('span', { class: 'desk' }, 'Klik op een foto om hem groot te zien, of sleep foto’s naar een map links. Shift selecteert een reeks, Ctrl+A alles in de map.'),
          h('span', { class: 'touch' }, 'Tik op een foto om hem groot te zien. Met de hokjes verplaats je foto’s naar een andere map.'))),
      h('div', { class: 'row tight actions' },
        app.answers.length ? button('Vorige persoon', async () => {
          try { if (await backOnePerson('controleren')) go('mensen'); }
          catch { go('controleren', { kind: 'error', text: 'Terugzetten lukte niet en er is niets veranderd. Probeer het nog eens.' }); }
        }, 'btn quiet prev') : null,
        button('Opnieuw beginnen', async () => {
          if (!(await askConfirm({ title: 'Opnieuw beginnen?', text: 'Je mapindeling en alle wijzigingen die je hier maakte worden verwijderd, ook de automatisch bewaarde kopie. Wat Mapjesmaker over personen heeft geleerd blijft staan, en je bestanden zelf blijven ongemoeid.', cancel: 'Annuleren', ok: 'Opnieuw beginnen' }))) return;
          discardBatch(); app.result = null; await discardSaved(); go('kiezen');
        }, 'btn'),
        button('Verder naar opslaan', () => go('opslaan'), 'btn primary'))),
    attention([...warnings, homeCard(), shotBar, overigBar], { open: view.attentionOpen ?? !matchMedia('(max-width: 600px)').matches, onToggle: (o) => { view.attentionOpen = o; } }),
    h('div', { class: 'fm' }, sidebar,
      h('section', { class: 'fm-main', 'aria-label': 'Inhoud van de map' }, head, rename, moveBar, undoBar, discoverBar, suggestBar, grid, more ? h('div', { class: 'row' }, more) : null)));
  if (mark) requestAnimationFrame(() => {
    if (document.activeElement !== document.body) return;
    [...page.querySelectorAll<HTMLElement>(mark.tag)].find((x) => (mark.label ? x.getAttribute('aria-label') === mark.label : x.textContent === mark.text))?.focus({ preventScroll: true });
  });
  return page;
}
