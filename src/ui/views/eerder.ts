import type { Sorting } from '../../history/history';
import { button, h } from '../dom';
import { icon } from '../icons';
import { folderWith } from '../miniFolder';
import { askConfirm } from '../confirm';
import { continueFromEarlier } from '../discard';
import { app, emit } from '../store';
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

  // A long sorting would push everything else off a phone: show the first folders, the rest on request.
  const LIMIT = 6;
  const tiles = folders.flatMap((sec) => [...sec.querySelectorAll<HTMLElement>('li')]);
  const showTiles = (all: boolean) => {
    tiles.forEach((li, i) => { li.hidden = !all && i >= LIMIT; });
    folders.forEach((sec) => { sec.hidden = ![...sec.querySelectorAll('li')].some((li) => !li.hidden); });
  };
  let all = false;
  const toggle = tiles.length > LIMIT ? button(`Toon alle ${tiles.length} mappen`, () => {
    all = !all; showTiles(all);
    toggle!.textContent = all ? 'Toon minder' : `Toon alle ${tiles.length} mappen`;
  }, 'btn sm') : null;
  showTiles(false);

  const addTo = button('Nieuwe foto’s hierbij sorteren', () => { void continueFromEarlier(s); }, 'btn primary');
  const forget = button('Verwijder uit geschiedenis', async () => {
    if (!(await askConfirm({ title: 'Uit de geschiedenis halen?', text: 'Alleen deze regel in de geschiedenis verdwijnt. Je foto’s en mappen op je computer blijven gewoon staan.', cancel: 'Annuleren', ok: 'Uit geschiedenis halen' }))) return;
    await app.history.remove(s.id);
    if (app.continueFrom?.id === s.id) app.continueFrom = null;
    emit();
  }, 'btn quiet');

  return h('article', { class: 'card sorting' },
    h('h2', {}, `Sortering van ${when(s.savedAt)}`),
    h('p', { class: 'muted' }, `${plural(s.count, 'bestand', 'bestanden')} in ${plural(s.folders.length, 'map', 'mappen')}, ${where}.`),
    ...folders, ...(toggle ? [h('div', { class: 'row' }, toggle)] : []),
    h('div', { class: 'row' }, addTo, forget));
}

export async function eerderTab(): Promise<HTMLElement> {
  const all = await app.history.list().catch(() => []);
  return h('div', { class: 'page tabpage' },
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
