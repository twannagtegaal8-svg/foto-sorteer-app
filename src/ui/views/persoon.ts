import { MAX_PART_BYTES, PHONE_PART_BYTES, writeZips } from '../../output/writeZip';
import { byYear, itemsOfPerson, personEntries, yearsLabel } from '../../people/timeline';
import type { Relation } from '../../types';
import { button, h } from '../dom';
import { icon } from '../icons';
import { openLightbox } from '../lightbox';
import { app, onDiscard } from '../store';
import { loadThumb, thumbNow } from '../thumbs';
import { plural } from '../words';
import { thenNowCard } from './thenNow';
import { startDuel } from './duel';

export const RELATION_LABEL: Record<Relation, string> = { familie: 'Familie', vriend: 'Vriend', ik: 'Ik', nee: 'Geen familie' };
const SHOWN_PER_YEAR = 9;
const onPhone = () => /Android|iPhone|iPad|iPod|Mobi/i.test(navigator.userAgent);

/** Zip links of the people's pages, freed when the batch is left. */
const zipUrls: string[] = [];
/** The page of each person: kept so another tab and back does not lose progress or download links. */
const shown = new Map<string, { name: string | undefined; relation: Relation; batch: unknown; stamp: string; el: HTMLElement }>();
onDiscard(() => { zipUrls.forEach((u) => URL.revokeObjectURL(u)); zipUrls.length = 0; shown.clear(); });

const missing = () => h('div', { class: 'page' },
  h('p', {}, h('a', { href: '#mensen' }, 'Terug naar alle mensen')),
  h('section', { class: 'card empty' }, icon('user'), h('h2', {}, 'Deze persoon staat niet meer in het geheugen'),
    h('a', { class: 'btn primary', href: '#mensen' }, 'Naar alle mensen')));

/** One person: a name, their photos from oldest to newest in a timeline, and one zip with only their photos. */
export async function personPage(id: string): Promise<HTMLElement> {
  const person = (await app.memory.load()).find((p) => p.id === id);
  if (!person) return missing();
  const result = app.result;
  const items = result ? itemsOfPerson(result, id, app.removed) : [];
  // Files taken out of the sorting, or dates moved to "onbekend", change what the page shows (and what its zip holds).
  const stamp = items.map((i) => `${i.id}@${i.takenAt?.getTime() ?? ''}`).join();
  const hit = shown.get(id);
  if (hit && hit.name === person.name && hit.relation === person.relation && hit.batch === result && hit.stamp === stamp) return hit.el;

  const files = new Map(items.map((i) => [i.id, i.file]));
  let name = person.name;
  const label = () => name || RELATION_LABEL[person.relation];

  const face = person.thumb
    ? h('img', { class: 'face', src: person.thumb, alt: 'Gezicht van deze persoon' })
    : h('div', { class: 'face empty' }, icon('user', 'i', 56));
  const input = h('input', { class: 'pr-name', type: 'text', maxlength: '60', placeholder: 'Geef een naam, bijvoorbeeld Oma', 'aria-label': 'Naam van deze persoon', value: name ?? '' });
  const zipBtn = h('button', { class: 'btn primary', type: 'button' });
  const words = () => { zipBtn.textContent = name ? `Bewaar alle foto’s van ${name} als zip` : 'Bewaar alle foto’s van deze persoon als zip'; };
  words();
  const saved = h('span', { class: 'muted', role: 'status' });
  input.addEventListener('change', async () => {
    await app.memory.rename(id, input.value);
    name = input.value.trim().slice(0, 60) || undefined;
    entry.name = name;
    input.value = name ?? '';
    words();
    el.querySelector('.tl')?.setAttribute('aria-label', `Foto’s van ${label()} per jaar`);
    saved.textContent = name ? `Opgeslagen als ${name}.` : 'Naam verwijderd.';
  });
  input.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); input.blur(); } });

  const head = h('div', { class: 'pr-head' }, face,
    h('div', {},
      input,
      h('p', { class: 'muted' }, `${RELATION_LABEL[person.relation]}${items.length ? ` · ${plural(items.length, 'bestand', 'bestanden')}${yearsLabel(items) ? `, ${yearsLabel(items)}` : ''}` : ''}`),
      saved));

  const back = h('p', {}, h('a', { href: '#mensen' }, 'Terug naar alle mensen'));
  let el: HTMLElement;
  const entry = { name, relation: person.relation, batch: result as unknown, stamp, el: undefined as unknown as HTMLElement };

  if (!items.length) {
    el = h('div', { class: 'page' }, back, head,
      h('section', { class: 'card empty' }, icon('image'),
        h('h2', {}, 'Nog geen foto’s om te laten zien'),
        h('p', { class: 'muted' }, 'Mapjesmaker bewaart alleen hoe iemand eruitziet, niet de foto’s zelf. Sorteer foto’s waar deze persoon op staat, dan zie je ze hier op een rij en kun je ze in één zip bewaren.'),
        h('a', { class: 'btn primary', href: '#sorteren' }, 'Foto’s sorteren')));
    entry.el = el; shown.set(id, entry);
    return el;
  }

  // ---- timeline
  const kind = new Map(items.map((i) => [i.id, i.kind]));
  const at = new Map(items.map((i, n) => [i.id, n]));
  const view = (start: number) => openLightbox({
    startAt: start,
    readonly: true,
    list: () => items.map((i) => ({ itemId: i.id, fileName: i.name, kind: i.kind, file: i.file })),
  });
  const years = byYear(items);
  const timeline = h('ol', { class: 'tl', 'aria-label': `Foto’s van ${label()} per jaar` }, ...years.map((y, k) => {
    const shownHere = y.items.slice(0, SHOWN_PER_YEAR);
    const rest = y.items.length - shownHere.length;
    const pics = shownHere.map((i) => {
      const img = h('img', { alt: '', draggable: 'false', ...(thumbNow(i.id) ? { src: thumbNow(i.id)! } : {}) });
      if (!thumbNow(i.id)) void loadThumb(i.id, i.file, kind.get(i.id) === 'video' ? 'video' : 'photo').then((url) => { if (url) img.src = url; });
      const b = h('button', { class: 'tl-pic', type: 'button', 'aria-label': `${i.name} bekijken` }, img, i.kind === 'video' ? h('span', { class: 'badge' }, icon('video', 'i', 14)) : null);
      b.addEventListener('click', () => view(at.get(i.id)!));
      return h('li', {}, b);
    });
    if (rest > 0) {
      const more = h('button', { class: 'tl-pic more', type: 'button', 'aria-label': `Nog ${plural(rest, 'bestand', 'bestanden')} uit ${y.year ?? 'zonder datum'} bekijken` }, `+${rest}`);
      more.addEventListener('click', () => view(at.get(y.items[SHOWN_PER_YEAR].id)!));
      pics.push(h('li', {}, more));
    }
    return h('li', { style: `--k:${Math.min(k, 8)}` },
      h('h3', {}, y.year === null ? 'Zonder datum' : String(y.year), h('span', { class: 'muted' }, plural(y.items.length, 'bestand', 'bestanden'))),
      h('ul', { class: 'tl-pics' }, ...pics));
  }));

  // ---- zip with only this person
  const status = h('p', { role: 'status', 'aria-live': 'polite' });
  const fill = h('i', {});
  const bar = h('div', { class: 'bar', hidden: '' }, fill);
  const links = h('div', { class: 'links' });
  let ctrl: AbortController | null = null;
  const stop = button('Stoppen', () => ctrl?.abort(), 'btn');
  stop.hidden = true;
  zipBtn.addEventListener('click', async () => {
    ctrl = new AbortController(); zipBtn.disabled = true; bar.hidden = false; stop.hidden = false; links.replaceChildren(); fill.style.width = '0';
    try {
      const entries = personEntries(items, label());
      const progress = (d: number) => { fill.style.width = `${Math.round((d / entries.length) * 100)}%`; status.textContent = `${d} van ${plural(entries.length, 'bestand', 'bestanden')} klaar…`; };
      for await (const z of writeZips(entries, files, progress, onPhone() ? PHONE_PART_BYTES : MAX_PART_BYTES, ctrl.signal)) {
        ctrl.signal.throwIfAborted();
        const url = URL.createObjectURL(z.blob); zipUrls.push(url);
        links.append(h('p', {}, h('a', { class: 'dl', href: url, download: z.name }, `Download ${z.name}`)));
      }
      status.textContent = 'Klaar. Kies hieronder het zipbestand om het te bewaren en pak het daarna uit. Je originelen zijn niet aangeraakt.';
    } catch (e) {
      status.textContent = (e as Error).name === 'AbortError' ? 'Gestopt.' : `Zippen is mislukt: ${(e as Error).message}`;
    } finally { zipBtn.disabled = false; bar.hidden = true; stop.hidden = true; }
  });

  const photoIds = items.filter((i) => i.kind === 'photo').map((i) => i.id);
  const duel = photoIds.length >= 4
    ? h('section', { class: 'card' }, h('h2', {}, 'Foto-duel'),
        h('p', { class: 'muted' }, 'Twee foto’s tegelijk: tik op de mooiste. Daarna zie je de beste foto’s van deze persoon op een rij.'),
        h('div', { class: 'row' }, button('Start het duel', () => startDuel(name ? `van ${name}` : 'van deze persoon', photoIds, location.hash), 'btn primary')))
    : null;
  el = h('div', { class: 'page' }, back, head, timeline, thenNowCard(person, items, () => name), duel,
    h('section', { class: 'card' },
      h('h2', {}, 'Alles van deze persoon bewaren'),
      h('p', { class: 'muted' }, 'Eén zipbestand met alleen de foto’s en video’s waar deze persoon op staat, per jaar in een eigen map. Handig om door te sturen. Het is een kopie: je originelen blijven staan en je sortering verandert niet.'),
      h('div', { class: 'row' }, zipBtn, stop), bar, status, links));
  entry.el = el; shown.set(id, entry);
  return el;
}

