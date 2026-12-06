import type { PlanEntry } from '../types';
import { bareCategory } from './edits';
import { button, h } from './dom';

export function overviewScreen(opts: {
  entries: PlanEntry[]; onRename: (oldName: string, newName: string) => void;
  onMove: (itemId: string, category: string) => void; onNext: () => void;
}): HTMLElement {
  const byTop = new Map<string, Map<string, PlanEntry[]>>();
  for (const e of opts.entries) {
    const cats = byTop.get(e.dirs[0]) ?? byTop.set(e.dirs[0], new Map()).get(e.dirs[0])!;
    (cats.get(e.dirs[1]) ?? cats.set(e.dirs[1], []).get(e.dirs[1])!).push(e);
  }
  const allCats = [...new Set(opts.entries.map((e) => bareCategory(e.dirs[1])))].sort();
  const tree = [...byTop].sort(([a], [b]) => a.localeCompare(b, 'nl')).map(([top, cats]) =>
    h('details', { open: '' }, h('summary', {}, `${top} (${[...cats.values()].reduce((n, l) => n + l.length, 0)})`),
      ...[...cats].map(([dir, list]) => h('details', { class: 'cat' },
        h('summary', {}, `${dir} (${list.length})`),
        h('div', { class: 'row' }, button('Hernoemen', () => {
          const n = prompt('Nieuwe naam voor deze map:', bareCategory(dir));
          if (n && n.trim()) opts.onRename(bareCategory(dir), n.trim());
        })),
        h('ul', {}, ...list.slice(0, 200).map((e) => h('li', {}, e.fileName, ' ',
          (() => {
            const sel = h('select', {}, ...allCats.map((c) => h('option', { value: c, selected: c === bareCategory(dir) }, c)));
            sel.addEventListener('change', () => opts.onMove(e.itemId, sel.value));
            return sel;
          })()))),
        list.length > 200 ? h('p', { class: 'muted' }, `… en nog ${list.length - 200} bestanden`) : null))));
  return h('section', {}, h('h2', {}, 'Zo worden je mapjes'), ...tree,
    h('div', { class: 'row' }, button('Verder naar opslaan', opts.onNext, 'primary')));
}
