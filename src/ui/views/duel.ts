import { createDuel, duelsFor, spread, type Duel } from '../../duel/duel';
import { duelSources, type DuelSource } from '../../duel/sources';
import { looksHeic } from '../../media/frames';
import { previewBlob } from '../../media/preview';
import { confetti } from '../confetti';
import { button, h } from '../dom';
import { icon } from '../icons';
import { openLightbox } from '../lightbox';
import { batchSaved } from '../saved';
import { banner } from '../shell';
import { app, emit, go, moveWithUndo, onDiscard } from '../store';
import { loadThumb, thumbNow } from '../thumbs';
import { plural } from '../words';
import { showFolderOf } from './controleren';

const MAX_POOL = 30;
const TOP = 10;
const FAVORITES = 'Favorieten';

interface Session {
  about: string; back: string; pool: string[]; offered: number; duel: Duel; total: number;
  pair: [string, string] | null; showTop: boolean;
  /** A choice is being shown; nothing else can be picked until the next pair is there. */
  busy: boolean;
  /** Which side to give the keyboard focus back to. */
  focus: 'a' | 'b' | null;
  /** Photos that could not be shown. */
  broken: Set<string>;
  /** The top that was put in Favorieten, and how to take that back. */
  saved: { ids: string; undo: () => void } | null;
}
let session: Session | null = null;
/** Why the choice of photos is on screen instead of a duel. */
let note: string | null = null;
/** Addresses of the files themselves, only for the screen on show. */
let urls: string[] = [];
/** Converted copies of photos the browser cannot show (HEIC), kept while this duel lasts. */
const converted = new Map<string, Promise<string | null>>();
let showsHeic: boolean | null = null;

const free = () => { urls.forEach((u) => URL.revokeObjectURL(u)); urls = []; };
const forgetConverted = () => { for (const p of converted.values()) void p.then((u) => { if (u) URL.revokeObjectURL(u); }); converted.clear(); };
onDiscard(() => { session = null; note = null; free(); forgetConverted(); });

function show() { if (location.hash === '#duel') emit(); else location.hash = '#duel'; }

/** Where the way back of the duel on screen leads, or null when no duel is open. */
export const duelBack = (): string | null => session?.back ?? null;

/**
 * Start a duel between photos (a folder, a person…) and go to the duel page. `about` finishes the sentence "6 foto’s …"
 * ("in Familie", "van Oma", or nothing); `back` is where the way back leads.
 */
export function startDuel(about: string, ids: string[], back: string) {
  const known = new Set(app.result?.items.filter((i) => i.kind === 'photo' && !app.removed.has(i.id)).map((i) => i.id));
  const offered = ids.filter((id) => known.has(id));
  forgetConverted();
  if (offered.length < 4) {
    session = null;
    const n = offered.length;
    note = `${n === 1 ? 'Er staat maar 1 foto' : n ? `Er staan maar ${n} foto’s` : 'Er staan geen foto’s'}${about && ` ${about}`}. Een duel heeft er minstens 4 nodig: kies hieronder iets groters.`;
  } else {
    const pool = spread(offered, MAX_POOL);
    const duel = createDuel(pool);
    note = null;
    session = { about, back, pool, offered: offered.length, duel, total: duelsFor(pool.length), pair: duel.next(), showTop: false, busy: false, focus: null, broken: new Set(), saved: null };
  }
  show();
}

const nothing = (text: string) => h('div', { class: 'page' },
  h('section', { class: 'card empty' }, icon('image'), h('h2', {}, 'Foto-duel'), h('p', { class: 'muted' }, text),
    h('a', { class: 'btn primary', href: '#sorteren' }, app.result ? 'Naar de mappen' : 'Foto’s kiezen')));

/** Choose what the duel is about: everything, one year or one subject. */
function chooser(): HTMLElement {
  const items = app.result!.items.filter((i) => !app.removed.has(i.id));
  const isPhoto = new Set(items.filter((i) => i.kind === 'photo').map((i) => i.id));
  const sorted = app.entries.filter((e) => isPhoto.has(e.itemId));
  // Before the folders exist (the people questions are still open) there is only "everything".
  const sources: DuelSource[] = sorted.length ? duelSources(sorted, (id) => isPhoto.has(id))
    : isPhoto.size >= 4 ? [{ key: 'alles', title: 'Alle foto’s', about: '', group: 'alles', ids: [...isPhoto] }] : [];
  if (!sources.length) return nothing('Voor een duel zijn minstens 4 foto’s nodig.');
  const group = (title: string, kind: DuelSource['group']) => {
    const list = sources.filter((x) => x.group === kind);
    if (!list.length) return null;
    return h('section', { class: 'card' }, h('h2', {}, title), h('div', { class: 'duel-picks' }, ...list.map((src) => {
      const b = h('button', { class: 'btn', type: 'button' }, src.title, h('span', { class: 'n' }, String(src.ids.length)));
      b.addEventListener('click', () => startDuel(src.about, src.ids, '#sorteren'));
      return b;
    })));
  };
  return h('div', { class: 'page duel' },
    h('p', {}, h('a', { href: '#sorteren' }, 'Terug')),
    h('h1', {}, 'Foto-duel'),
    h('p', { class: 'muted' }, 'Twee foto’s tegelijk, jij tikt op de mooiste. Na een paar rondes zie je jouw top 10. Waar zal het over gaan?'),
    note ? banner('info', note) : null,
    group('Alles', 'alles'), group('Per jaar', 'jaar'), group('Per map', 'map'));
}

/** What the arrow keys do on the duel on screen right now (one listener for the whole page, so old duels never answer). */
let onKey: ((e: KeyboardEvent) => void) | null = null;
document.addEventListener('keydown', (e) => {
  // With Alt, Ctrl or Cmd the arrows belong to the browser (Alt+Left is "back").
  if (location.hash !== '#duel' || e.altKey || e.ctrlKey || e.metaKey || e.shiftKey || e.repeat) return;
  if (e.target instanceof HTMLInputElement || document.querySelector('dialog[open]')) return;
  onKey?.(e);
});

const convert = (id: string, file: File) => {
  let p = converted.get(id);
  if (!p) { p = previewBlob(file).then((b) => URL.createObjectURL(b), () => null); converted.set(id, p); }
  return p;
};

/** The photos still to come are converted ahead, one at a time, so later duels do not have to wait. */
async function convertAhead(s: Session, files: Map<string, File>) {
  for (const id of s.pool) {
    if (session !== s) return;
    const f = files.get(id);
    if (f && looksHeic(f)) await convert(id, f);
  }
}

/** A photo with a spinner until it is there. The file itself where the browser can show it, otherwise a converted copy. */
function picture(s: Session, id: string, files: Map<string, File>, onBroken: () => void): HTMLElement {
  const file = files.get(id)!;
  const img = h('img', { alt: '', draggable: 'false' });
  const box = h('span', { class: 'shot' }, img);
  img.addEventListener('load', () => box.classList.add('ready'));
  const direct = () => { const u = URL.createObjectURL(file); urls.push(u); img.src = u; };
  const viaConverter = async () => {
    const u = await convert(id, file);
    if (!u) { onBroken(); return; }
    img.addEventListener('error', onBroken, { once: true });
    img.src = u;
  };
  if (!looksHeic(file)) { img.addEventListener('error', onBroken, { once: true }); direct(); }
  else if (converted.has(id) || showsHeic === false) void viaConverter();
  else {
    img.addEventListener('load', () => { showsHeic = true; }, { once: true });
    img.addEventListener('error', () => {
      // A browser that already showed a HEIC photo can show them: then only this file is the problem.
      const first = showsHeic === null;
      showsHeic ??= false;
      void viaConverter().then(() => { if (first) void convertAhead(s, files); });
    }, { once: true });
    direct();
  }
  return box;
}

/** A photo that cannot be shown leaves the duel; the others carry on. */
function broken(s: Session, id: string) {
  if (session !== s || s.broken.has(id)) return;
  s.broken.add(id);
  s.duel.drop([id]);
  if (s.busy) return; // a choice is being shown; its own timer draws the next pair, without this photo
  if (s.pair?.includes(id)) s.pair = s.duel.next();
  emit();
}

export async function duelPage(): Promise<HTMLElement> {
  free();
  onKey = null;
  if (!app.result) return nothing('Kies eerst je foto’s. Daarna kun je ze tegen elkaar laten uitkomen.');
  const s = session;
  if (!s) return chooser();
  const items = new Map(app.result.items.map((i) => [i.id, i]));
  const files = new Map(app.result.items.map((i) => [i.id, i.file]));
  // Photos taken out of the sorting since the duel began no longer take part.
  const gone = s.pool.filter((id) => app.removed.has(id));
  if (gone.length) { s.duel.drop(gone); if (s.pair?.some((id) => gone.includes(id))) s.pair = s.duel.next(); }
  const back = h('p', {}, h('a', { href: s.back }, 'Terug'));
  const view = (id: string) => ({ itemId: id, fileName: items.get(id)!.name, kind: 'photo' as const, file: items.get(id)!.file });
  const others = () => button('Andere foto’s kiezen', () => { session = null; note = null; forgetConverted(); emit(); }, 'btn quiet');
  const about = s.about && ` ${s.about}`;
  const from = s.offered > s.pool.length
    ? `${s.pool.length} van de ${s.offered} foto’s${about}, verspreid gekozen`
    : `${plural(s.pool.length, 'foto', 'foto’s')}${about}`;
  const skipped = s.broken.size ? ` ${s.broken.size === 1 ? '1 foto kon niet getoond worden en doet' : `${s.broken.size} foto’s konden niet getoond worden en doen`} niet mee.` : '';

  // ---- the results
  if (s.showTop || !s.pair) {
    const top = s.duel.ranking().slice(0, TOP);
    if (!top.length) return nothing('Geen van deze foto’s kon getoond worden.');
    const look = (start: number) => openLightbox({ startAt: start, readonly: true, list: () => top.map(view) });
    const place = (id: string, i: number, small: boolean) => {
      const b = h('button', { class: small ? 'runner' : `place p${i + 1}`, type: 'button', 'aria-label': `Nummer ${i + 1}: ${items.get(id)!.name} bekijken` });
      if (small) {
        // The small ones use the little previews, so ten big photos are not held in memory at once.
        const img = h('img', { alt: '', draggable: 'false', ...(thumbNow(id) ? { src: thumbNow(id)! } : {}) });
        if (!thumbNow(id)) void loadThumb(id, files.get(id)!, 'photo').then((u) => { if (u) img.src = u; });
        b.append(img);
      } else b.append(picture(s, id, files, () => broken(s, id)));
      b.append(h('span', { class: small ? 'medal small' : 'medal', 'aria-hidden': 'true' }, String(i + 1)));
      b.addEventListener('click', () => look(i));
      return b;
    };

    // ---- keep the top: move to Favorieten, with a way back
    const key = top.join();
    const ready = top.every((id) => app.entries.some((e) => e.itemId === id));
    const status = h('p', { role: 'status', 'aria-live': 'polite' });
    const after = h('div', { class: 'row' });
    const save = button(`Zet de top ${top.length} in de map ${FAVORITES}`, () => {
      s.saved?.undo(); // an earlier top makes room for this one
      s.saved = { ids: key, undo: moveWithUndo(top, FAVORITES) };
      confetti(save);
      paint();
      after.querySelector('button')?.focus(); // the pressed button is switched off now: keyboard users land on "undo"
    }, 'btn primary');
    const paint = () => {
      const done = s.saved?.ids === key;
      save.disabled = done || !ready;
      status.textContent = !ready ? 'De mappen zijn nog niet klaar: beantwoord eerst de vragen over de mensen. Daarna kun je de top bewaren.'
        : done ? `De top ${top.length} staat nu in de map ${FAVORITES} (bij elk jaar een eigen). Ze zijn daarheen verhuisd uit hun oude map.${batchSaved() ? ' Je had al opgeslagen: sla nog een keer op om dit ook op je computer te krijgen.' : ''}` : '';
      after.replaceChildren(...(done ? [
        button('Ongedaan maken', () => { s.saved?.undo(); s.saved = null; paint(); status.textContent = 'Ongedaan gemaakt: de foto’s staan weer in hun oude map.'; save.focus(); }, 'btn'),
        ...(app.step === 'controleren' || app.step === 'opslaan' ? [button(`Bekijk de map ${FAVORITES}`, () => {
          showFolderOf(top[0]);
          location.hash = '#sorteren';
          if (app.step !== 'controleren') go('controleren');
        }, 'btn')] : []),
      ] : []));
      after.hidden = !done;
    };
    paint();

    const more = button('Nog een ronde', () => {
      s.total = s.duel.rounds + Math.max(6, Math.round(s.pool.length / 2));
      s.showTop = false;
      emit();
    }, 'btn');
    more.hidden = !s.pair; // every pair has been shown: the standings are final
    return h('div', { class: 'page duel' }, back,
      h('h1', {}, `Jouw top ${top.length}`),
      h('p', { class: 'muted' }, `Uit ${from}, na ${plural(s.duel.rounds, 'duel', 'duels')}.${skipped}`),
      h('div', { class: 'podium' }, ...[1, 0, 2].filter((i) => top[i]).map((i) => place(top[i], i, false))),
      top.length > 3 ? h('ol', { class: 'runners', start: '4' }, ...top.slice(3).map((id, k) => h('li', {}, place(id, k + 3, true)))) : null,
      h('div', { class: 'row' }, save, more, h('a', { class: 'btn', href: s.back }, 'Klaar')),
      status, after, h('div', { class: 'row' }, others()));
  }

  // ---- a duel
  const [a, b] = s.pair;
  const choose = (winner: string, loser: string | null, byKeyboard: boolean) => {
    if (s.busy || session !== s) return;
    s.busy = true;
    s.focus = byKeyboard ? (winner === a ? 'a' : 'b') : null;
    if (loser) s.duel.pick(winner, loser); else s.duel.skip(a, b);
    arena.classList.add('chosen');
    if (loser) (winner === a ? cardA : cardB).classList.add('won');
    setTimeout(() => {
      s.busy = false;
      if (session !== s) return;
      s.pair = s.duel.next();
      if (s.duel.rounds >= s.total || !s.pair) s.showTop = true;
      emit();
    }, window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ? 0 : 380);
  };
  const card = (id: string, other: string, side: string) => {
    const c = h('button', { class: 'duel-card', type: 'button', 'aria-label': `${side} foto is mooier: ${items.get(id)!.name}` }, picture(s, id, files, () => broken(s, id)));
    // A click without a pointer (Enter or space) counts as keyboard use.
    c.addEventListener('click', (e) => choose(id, other, e.detail === 0));
    const larger = h('button', { class: 'btn sm quiet zoom', type: 'button', onClick: () => openLightbox({ startAt: 0, readonly: true, list: () => [view(id)] }) },
      icon('zoom'), h('span', {}, 'Groter bekijken'));
    larger.setAttribute('aria-label', `${side} foto groter bekijken`);
    return { c, side: h('div', { class: 'duel-side' }, c, larger) };
  };
  // Not "left" and "right": on a phone held upright they are under each other.
  const left = card(a, b, 'Eerste'), right = card(b, a, 'Tweede');
  const cardA = left.c, cardB = right.c;
  const arena = h('div', { class: 'arena' }, left.side, h('span', { class: 'or', 'aria-hidden': 'true' }, 'of'), right.side);
  onKey = (e) => {
    if (e.key === 'ArrowLeft') choose(a, b, true);
    else if (e.key === 'ArrowRight') choose(b, a, true);
    else if (e.key === 'ArrowDown') { e.preventDefault(); choose(a, null, true); } // not scrolling: it answers
  };
  if (s.focus) {
    const target = s.focus === 'a' ? cardA : cardB;
    // Once the new pair is on the page: keyboard users keep their place.
    setTimeout(() => { if (target.isConnected && document.activeElement === document.body) target.focus({ preventScroll: true }); }, 0);
  }

  const done = s.duel.rounds;
  return h('div', { class: 'page duel' }, back,
    h('h1', {}, 'Welke foto is mooier?'),
    h('p', { class: 'muted' }, `${from}. Tik op de mooiste.`,
      h('span', { class: 'desk' }, ' Of gebruik de pijltjestoetsen: links, rechts, of omlaag voor allebei even mooi.'), skipped),
    h('div', { class: 'duel-progress', role: 'progressbar', 'aria-valuemin': '0', 'aria-valuemax': String(s.total), 'aria-valuenow': String(done), 'aria-label': 'Voortgang van het duel' },
      h('i', { style: `width:${Math.round((done / s.total) * 100)}%` }), h('span', {}, `Duel ${Math.min(done + 1, s.total)} van ${s.total}`)),
    arena,
    h('div', { class: 'row center' },
      h('button', { class: 'btn', type: 'button', onClick: (e: MouseEvent) => choose(a, null, e.detail === 0) }, 'Allebei even mooi'),
      done >= 5 ? button('Toon mijn top', () => { s.showTop = true; emit(); }, 'btn') : null,
      others()));
}
