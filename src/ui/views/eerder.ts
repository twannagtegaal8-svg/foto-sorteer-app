import type { Sorting } from '../../history/history';
import { button, h } from '../dom';
import { icon } from '../icons';
import { folderWith } from '../miniFolder';
import { batchSaved } from '../saved';
import { app, continueSorting, emit } from '../store';
import { when } from '../when';
import { plural } from '../words';

function card(s: Sorting): HTMLElement {
  const tree = new Map<string, Sorting['folders']>();
  for (const f of s.folders) (tree.get(f.dirs[0]) ?? tree.set(f.dirs[0], []).get(f.dirs[0])!).push(f);

  const where = s.mode === 'map' && s.folderName ? `opgeslagen in de map “${s.folderName}”` : 'bewaard als zipbestanden';
  const folders = [...tree].map(([top, subs]) => h('section', {},
    h('h3', {}, top),
    h('ul', { class: 'shelf', 'aria-label': `Mappen in ${top}` }, ...subs.map((f) =>
      h('li', {}, folderWith(f.thumbs), h('b', {}, f.dirs[1]), h('span', { class: 'muted' }, plural(f.count, 'bestand', 'bestanden')))))));

  const addTo = button('Nieuwe foto’s hierbij sorteren', () => {
    if (app.result && !batchSaved() && !confirm('Je huidige sortering wordt gesloten en is dan weg als je haar niet hebt bewaard. Doorgaan?')) return;
    continueSorting(s);
    location.hash = '#sorteren';
  }, 'btn primary');
  const forget = button('Verwijder uit geschiedenis', async () => {
    if (!confirm('Alleen deze regel in de geschiedenis verdwijnt. Je foto’s en mappen op je computer blijven gewoon staan. Doorgaan?')) return;
    await app.history.remove(s.id);
    if (app.continueFrom?.id === s.id) app.continueFrom = null;
    emit();
  }, 'btn quiet');

  return h('article', { class: 'card sorting' },
    h('h2', {}, `Sortering van ${when(s.savedAt)}`),
    h('p', { class: 'muted' }, `${plural(s.count, 'bestand', 'bestanden')} in ${plural(s.folders.length, 'map', 'mappen')}, ${where}.`),
    ...folders,
    h('div', { class: 'row' }, addTo, forget));
}

export async function eerderTab(): Promise<HTMLElement> {
  const all = await app.history.list().catch(() => []);
  return h('div', { class: 'page' },
    h('h1', {}, 'Eerdere sorteringen'),
    ...(all.length
      ? [
          h('p', { class: 'lead' }, 'Heb je nieuwe foto’s? Sorteer ze erbij, dan komen ze in dezelfde mappen als de vorige keer. Hier staan alleen de mapnamen en een paar kleine voorbeeldplaatjes, en alleen in deze browser.'),
          ...all.map(card),
        ]
      : [h('div', { class: 'card empty' }, icon('folder'),
          h('h2', {}, 'Nog geen eerdere sorteringen'),
          h('p', { class: 'muted' }, 'Zodra je een sortering bewaart, staat die hier. Later kun je er dan nieuwe foto’s bij sorteren.'),
          h('a', { class: 'btn primary', href: '#sorteren' }, 'Foto’s sorteren'))]));
}
