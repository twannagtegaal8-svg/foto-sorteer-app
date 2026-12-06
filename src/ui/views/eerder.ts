import type { Sorting } from '../../history/history';
import { button, h } from '../dom';
import { icon } from '../icons';
import { batchSaved } from '../saved';
import { app, continueSorting, emit } from '../store';
import { when } from '../when';

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

function card(s: Sorting): HTMLElement {
  const tree = new Map<string, Sorting['folders']>();
  for (const f of s.folders) (tree.get(f.dirs[0]) ?? tree.set(f.dirs[0], []).get(f.dirs[0])!).push(f);

  const where = s.mode === 'map' && s.folderName ? `opgeslagen in de map “${s.folderName}”` : 'bewaard als zipbestanden';
  const list = h('ul', { class: 'ftree', 'aria-label': `Mappen van de sortering van ${when(s.savedAt)}` }, ...[...tree].map(([top, subs]) =>
    h('li', {}, icon('folder'), top,
      h('ul', {}, ...subs.map((f) => h('li', { class: 'hrow' }, icon('folderFill'), f.dirs[1], h('span', { class: 'muted' }, ` (${f.count})`),
        f.thumbs.length ? h('span', { class: 'hthumbs', 'aria-hidden': 'true' }, ...f.thumbs.map((t) => h('img', { src: t, alt: '', width: '28', height: '28' }))) : null))))));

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

  return h('article', { class: 'sorting' },
    h('h3', {}, `Sortering van ${when(s.savedAt)}`),
    h('p', { class: 'muted' }, `${plural(s.count, 'bestand', 'bestanden')} in ${plural(s.folders.length, 'map', 'mappen')}, ${where}.`),
    list,
    h('div', { class: 'row' }, addTo, forget));
}

export async function eerderTab(): Promise<HTMLElement> {
  const all = await app.history.list().catch(() => []);
  return h('div', {},
    h('h2', {}, 'Eerdere sorteringen'),
    all.length
      ? h('div', {},
          h('p', { class: 'muted' }, 'Hier staan de sorteringen die je hebt bewaard. Heb je nieuwe foto’s, kies dan Nieuwe foto’s hierbij sorteren: ze komen in dezelfde mappen terecht als de vorige keer. Alleen de mapnamen en een paar kleine voorbeeldplaatjes staan hier, niet je foto’s zelf, en alleen in deze browser.'),
          ...all.map(card))
      : h('div', { class: 'empty' }, icon('folder'),
          h('h3', {}, 'Nog geen eerdere sorteringen'),
          h('p', { class: 'muted' }, 'Zodra je een sortering bewaart, staat die hier. Later kun je er dan nieuwe foto’s bij sorteren.'),
          h('a', { class: 'btn primary', href: '#sorteren' }, 'Foto’s sorteren')));
}
