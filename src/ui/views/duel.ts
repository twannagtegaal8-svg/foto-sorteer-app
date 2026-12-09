import { createDuel, duelsFor, spread, type Duel } from '../../duel/duel';
import { button, h } from '../dom';
import { confetti } from '../confetti';
import { icon } from '../icons';
import { openLightbox } from '../lightbox';
import { app, emit, moveItems, onDiscard } from '../store';
import { heicFallback } from '../thumbs';
import { plural } from '../words';

const MAX_POOL = 30;
const TOP = 10;
const FAVORITES = 'Favorieten';

interface Session {
  title: string; back: string; pool: string[]; duel: Duel; total: number;
  pair: [string, string] | null; showTop: boolean; saved: boolean;
}
let session: Session | null = null;
let urls: string[] = [];
const free = () => { urls.forEach((u) => URL.revokeObjectURL(u)); urls = []; };
onDiscard(() => { session = null; free(); });

/** Where the way back of the duel on screen leads, or null when no duel is open. */
export const duelBack = (): string | null => session?.back ?? null;

/** Start a duel between photos (a folder, a person…) and go to the duel page. `back` is where the way back leads. */
export function startDuel(title: string, ids: string[], back: string) {
  const known = new Set(app.result?.items.filter((i) => i.kind === 'photo' && !app.removed.has(i.id)).map((i) => i.id));
  const pool = spread(ids.filter((id) => known.has(id)), MAX_POOL);
  const duel = createDuel(pool);
  session = { title, back, pool, duel, total: duelsFor(pool.length), pair: duel.next(), showTop: false, saved: false };
  if (location.hash === '#duel') emit(); else location.hash = '#duel';
}

const nothing = (text: string) => h('div', { class: 'page' }, h('h1', {}, 'Foto-duel'),
  h('section', { class: 'card empty' }, icon('image'), h('h2', {}, 'Nog geen duel'), h('p', { class: 'muted' }, text),
    h('a', { class: 'btn primary', href: '#sorteren' }, 'Naar de mappen')));

/** What the arrow keys do on the duel on screen right now (one listener for the whole page, so old duels never answer). */
let onKey: ((e: KeyboardEvent) => void) | null = null;
document.addEventListener('keydown', (e) => {
  if (location.hash !== '#duel' || e.target instanceof HTMLInputElement || document.querySelector('dialog[open]')) return;
  onKey?.(e);
});

export async function duelPage(): Promise<HTMLElement> {
  free();
  onKey = null;
  const s = session;
  if (!app.result || !s) return nothing('Open een map met foto’s en kies daar Foto-duel. Dan kies jij steeds de mooiste van twee foto’s.');
  if (s.pool.length < 4) return nothing('Voor een duel zijn minstens 4 foto’s nodig. Kies een map met meer foto’s.');
  const items = new Map(app.result.items.map((i) => [i.id, i]));
  const back = h('p', {}, h('a', { href: s.back }, 'Terug'));

  /** A photo at a size worth judging; the file itself, no copy. */
  const photo = (id: string, cls = '') => {
    const file = items.get(id)!.file;
    const url = URL.createObjectURL(file); urls.push(url);
    const img = h('img', { src: url, alt: '', draggable: 'false', class: cls });
    heicFallback(img, file, (u) => urls.push(u));
    return img;
  };

  // ---- the results
  if (s.showTop || !s.pair) {
    const top = s.duel.ranking().slice(0, TOP);
    const look = (start: number) => openLightbox({ startAt: start, readonly: true, list: () => top.map((id) => ({ itemId: id, fileName: items.get(id)!.name, kind: 'photo' as const, file: items.get(id)!.file })) });
    const medal = (id: string, i: number) => {
      const b = h('button', { class: `place p${i + 1}`, type: 'button', 'aria-label': `Nummer ${i + 1}: ${items.get(id)!.name} bekijken` }, photo(id), h('span', { class: 'medal', 'aria-hidden': 'true' }, String(i + 1)));
      b.addEventListener('click', () => look(i));
      return b;
    };
    const status = h('p', { role: 'status', 'aria-live': 'polite' }, s.saved ? `De top ${top.length} staat in de map ${FAVORITES}. Je vindt hem bij Controleren.` : '');
    const save = button(`Zet de top ${top.length} in de map ${FAVORITES}`, () => {
      moveItems(top, FAVORITES); s.saved = true; confetti(save);
      status.textContent = `De top ${top.length} staat in de map ${FAVORITES}. Je vindt hem bij Controleren.`;
      save.disabled = true;
    }, 'btn primary');
    save.disabled = s.saved;
    /** More duels on the same photos: the standings so far are kept. */
    const more = button('Nog een ronde', () => {
      s.total = s.duel.rounds + Math.max(6, Math.round(s.pool.length / 2));
      s.showTop = false;
      emit();
    }, 'btn');
    more.hidden = !s.pair; // every pair has been shown: the standings are final
    return h('div', { class: 'page duel' }, back,
      h('h1', {}, `Jouw top ${top.length}`),
      h('p', { class: 'muted' }, `Uit ${plural(s.pool.length, 'foto', 'foto’s')} in ${s.title}, na ${plural(s.duel.rounds, 'duel', 'duels')}.`),
      h('div', { class: 'podium' }, ...[1, 0, 2].filter((i) => top[i]).map((i) => medal(top[i], i))),
      top.length > 3 ? h('ol', { class: 'runners', start: '4' }, ...top.slice(3).map((id, k) => h('li', {}, (() => {
        const b = h('button', { class: 'runner', type: 'button', 'aria-label': `Nummer ${k + 4}: ${items.get(id)!.name} bekijken` }, photo(id), h('span', { class: 'medal small', 'aria-hidden': 'true' }, String(k + 4)));
        b.addEventListener('click', () => look(k + 3));
        return b;
      })()))) : null,
      h('div', { class: 'row' }, save, more, h('a', { class: 'btn', href: s.back }, 'Klaar')), status);
  }

  // ---- a duel
  const [a, b] = s.pair;
  const left = items.get(a)!, right = items.get(b)!;
  let locked = false;
  const choose = (winner: string, loser: string | null) => {
    if (locked) return;
    locked = true;
    if (loser) s.duel.pick(winner, loser); else s.duel.skip(a, b);
    arena.classList.add('chosen');
    if (loser) (winner === a ? cardA : cardB).classList.add('won');
    setTimeout(() => {
      s.pair = s.duel.next();
      if (s.duel.rounds >= s.total || !s.pair) s.showTop = true;
      emit();
    }, window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ? 0 : 380);
  };
  const card = (id: string, name: string, other: string) => {
    const c = h('button', { class: 'duel-card', type: 'button', 'aria-label': `Deze foto is mooier: ${name}` }, photo(id));
    c.addEventListener('click', () => choose(id, other));
    return c;
  };
  const cardA = card(a, left.name, b), cardB = card(b, right.name, a);
  const arena = h('div', { class: 'arena' }, cardA, h('span', { class: 'or', 'aria-hidden': 'true' }, 'of'), cardB);
  const done = s.duel.rounds;
  const enlarge = (id: string, wide: string, narrow: string) => { const f = items.get(id)!; const b = h('button', { class: 'btn sm quiet', type: 'button' }, h('span', { class: 'on-wide' }, `${wide} foto groter`), h('span', { class: 'on-narrow' }, `${narrow} foto groter`)); b.addEventListener('click', () => openLightbox({ startAt: 0, readonly: true, list: () => [{ itemId: id, fileName: f.name, kind: 'photo', file: f.file }] })); return b; };
  onKey = (e) => { if (e.key === 'ArrowLeft') choose(a, b); else if (e.key === 'ArrowRight') choose(b, a); };

  return h('div', { class: 'page duel' }, back,
    h('h1', {}, 'Welke foto is mooier?'),
    h('p', { class: 'muted' }, `${s.title}. Tik op de mooiste, of gebruik de pijltjestoetsen.`),
    h('div', { class: 'duel-progress', role: 'progressbar', 'aria-valuemin': '0', 'aria-valuemax': String(s.total), 'aria-valuenow': String(done), 'aria-label': 'Voortgang van het duel' },
      h('i', { style: `width:${Math.round((done / s.total) * 100)}%` }), h('span', {}, `Duel ${Math.min(done + 1, s.total)} van ${s.total}`)),
    arena,
    h('div', { class: 'row' },
      enlarge(a, 'Linker', 'Bovenste'), enlarge(b, 'Rechter', 'Onderste'),
      button('Allebei even mooi', () => choose(a, null), 'btn'),
      done >= 5 ? button('Toon mijn top', () => { s.showTop = true; emit(); }, 'btn') : null));
}
