import type { PlanEntry } from '../../types';
import { button, h } from '../dom';
import { icon } from '../icons';
import { bareCategory, moveEntry, renameCategory } from '../edits';
import { banner } from '../shell';
import { app, emit, fileMap, go } from '../store';

let urls: string[] = [];
const openCats = new Set<string>(); // keeps folders open across re-renders
const revokeAll = () => { urls.forEach(URL.revokeObjectURL); urls = []; };
const count = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

export async function stepControleren(): Promise<HTMLElement> {
  revokeAll();
  const entries = app.entries;
  const files = fileMap();
  const kind = new Map(app.result!.items.map((i) => [i.id, i.kind]));
  const photos = entries.filter((e) => kind.get(e.itemId) === 'photo').length;
  const videos = entries.length - photos;
  const w = app.result!.warnings;

  const byTop = new Map<string, Map<string, PlanEntry[]>>();
  for (const e of entries) {
    const cats = byTop.get(e.dirs[0]) ?? byTop.set(e.dirs[0], new Map()).get(e.dirs[0])!;
    (cats.get(e.dirs[1]) ?? cats.set(e.dirs[1], []).get(e.dirs[1])!).push(e);
  }
  const allCats = [...new Set(entries.map((e) => bareCategory(e.dirs[1])))].sort((a, b) => a.localeCompare(b, 'nl'));
  const folderCount = [...byTop.values()].reduce((n, c) => n + c.size, 0) + byTop.size;

  const redo = (fn: () => PlanEntry[]) => { app.entries = fn(); emit(); };

  const subfolder = (dir: string, list: PlanEntry[]) => {
    const body = h('div', { class: 'inner' });
    const d = h('details', { class: 'folder sub' }, h('summary', {}, icon('folder'), dir, h('span', { class: 'n' }, String(list.length))), body);
    let built = false;
    const bare = bareCategory(dir);
    const build = () => {
      if (built) return;
      built = true;
      const form = h('form', { class: 'rename' });
      const input = h('input', { type: 'text', value: bare, 'aria-label': 'Nieuwe naam van de map', required: '' });
      form.append(input, h('button', { class: 'btn sm primary', type: 'submit' }, 'Naam opslaan'));
      form.addEventListener('submit', (e) => { e.preventDefault(); const n = input.value.trim(); if (n && n !== bare) { openCats.delete(bare); openCats.add(n); redo(() => renameCategory(app.entries, bare, n)); } });
      const thumbs = h('div', { class: 'thumbs' });
      for (const e of list.slice(0, 8)) {
        const f = files.get(e.itemId);
        if (f && kind.get(e.itemId) === 'photo') { const u = URL.createObjectURL(f); urls.push(u); thumbs.append(h('img', { src: u, alt: '', loading: 'lazy' })); }
      }
      const ul = h('ul', { class: 'files' }, ...list.slice(0, 100).map((e) => {
        const sel = h('select', { 'aria-label': `Verplaats ${e.fileName} naar een andere map` }, ...allCats.map((c) => h('option', { value: c, ...(c === bare ? { selected: '' } : {}) }, c)));
        sel.addEventListener('change', () => redo(() => moveEntry(app.entries, e.itemId, sel.value)));
        return h('li', {}, icon(kind.get(e.itemId) === 'video' ? 'video' : 'image'), h('span', { class: 'nm' }, e.fileName), h('span', { class: 'sel' }, sel));
      }));
      body.append(h('p', { class: 'muted', style: 'margin:.2rem 0' }, 'Andere naam nodig? Pas hem hier aan. De map krijgt overal dezelfde naam.'), form, thumbs, ul,
        ...(list.length > 100 ? [h('p', { class: 'muted' }, `En nog ${list.length - 100} bestanden.`)] : []));
    };
    d.addEventListener('toggle', () => { if (d.open) { openCats.add(bare); build(); } else openCats.delete(bare); });
    if (openCats.has(bare)) { d.open = true; build(); }
    return d;
  };

  const tree = [...byTop].sort(([a], [b]) => a.localeCompare(b, 'nl')).map(([top, cats]) => h('details', { class: 'folder', open: '' },
    h('summary', {}, icon('folder'), top, h('span', { class: 'n' }, String([...cats.values()].reduce((n, l) => n + l.length, 0)))),
    ...[...cats].sort(([a], [b]) => a.localeCompare(b, 'nl')).map(([dir, list]) => subfolder(dir, list))));

  const warnings: HTMLElement[] = [];
  if (w.contentOff) warnings.push(banner('warn', 'Het herkennen van wat er op foto’s staat (strand, eten…) kwam niet op gang. Die bestanden staan nu in Overig. Probeer het later opnieuw met een goede internetverbinding.'));
  if (w.facesOff) warnings.push(banner('warn', 'Het herkennen van gezichten kwam niet op gang, dus familie en vrienden zijn niet apart gezet. Probeer het later opnieuw met een goede internetverbinding.'));
  if (w.undecodable) warnings.push(banner('info', `${count(w.undecodable, 'bestand kon', 'bestanden konden')} niet bekeken worden door je browser (bijvoorbeeld HEIC van een iPhone). Ze zijn wel gesorteerd op datum en plaats.`));

  return h('div', {},
    h('h2', {}, 'Zo worden je mapjes'),
    h('p', { class: 'muted' }, 'Controleer de indeling. Je kunt een map hernoemen of een bestand naar een andere map zetten. Er verandert nog niets op je schijf.'),
    ...warnings,
    h('p', { class: 'summary' },
      h('span', {}, h('b', {}, String(photos)), photos === 1 ? 'foto' : 'foto’s'),
      h('span', {}, h('b', {}, String(videos)), videos === 1 ? 'video' : 'video’s'),
      h('span', {}, h('b', {}, String(folderCount)), folderCount === 1 ? 'map' : 'mappen')),
    ...tree,
    h('div', { class: 'row' },
      button('Verder naar opslaan', () => go('opslaan'), 'btn primary'),
      button('Opnieuw beginnen', () => { revokeAll(); openCats.clear(); app.result = null; go('kiezen'); }, 'btn')));
}
