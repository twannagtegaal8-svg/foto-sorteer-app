import { openImage } from '../../media/frames';
import { MATCH_THRESHOLD, personSimilarity } from '../../people/faces';
import { faceFrame, laterLabel, thenNowPics } from '../../people/thenNow';
import { sanitizeName } from '../../plan/names';
import type { MediaItem, PersonRecord } from '../../types';
import { button, h } from '../dom';
import { canCopyImage, canShareFile, copyImage, shareFile } from '../share';
import { app, onDiscard } from '../store';

/** Size of one picture in the "then and now" image. */
const W = 720, H = 900;
const DAY = (d: Date) => d.toLocaleDateString('nl-NL', { day: 'numeric', month: 'long', year: 'numeric' });

/** Finished cut-outs, newest last, so flipping back and forth does not redo them. Few: each is a few MB. */
const KEPT = 12;
const cutouts = new Map<string, HTMLCanvasElement>();
/** Addresses of the pictures made to share, freed with the batch. */
const made = new Set<string>();
onDiscard(() => { cutouts.clear(); made.forEach((u) => URL.revokeObjectURL(u)); made.clear(); });

/** Full-size photos are heavy: one is worked on at a time. */
let turn: Promise<unknown> = Promise.resolve();
function inTurn<T>(work: () => Promise<T>): Promise<T> {
  const run = turn.then(work);
  turn = run.catch(() => undefined);
  return run;
}

const canvas = (width = W, height = H) => { const c = document.createElement('canvas'); c.width = width; c.height = height; return c; };

const blank = (text: string) => {
  const c = canvas();
  const g = c.getContext('2d')!;
  g.fillStyle = '#1e2227'; g.fillRect(0, 0, W, H);
  g.fillStyle = '#a3acb9'; g.font = '32px system-ui, sans-serif'; g.textAlign = 'center'; g.fillText(text, W / 2, H / 2);
  return c;
};

/** Where this person's face is on the photo; null when it cannot be told (then the middle of the photo is used). */
async function faceBox(full: ImageBitmap, person: PersonRecord): Promise<number[] | null> {
  if (app.faces.isDisabled?.()) return null;
  try {
    const small = await createImageBitmap(full, { resizeWidth: Math.min(1024, full.width), resizeQuality: 'medium' });
    try {
      const best = (await app.faces.faces(small)).map((f) => ({ f, s: personSimilarity(f.embedding, person) })).sort((a, b) => b.s - a.s)[0];
      const k = full.width / small.width;
      return best && best.s >= MATCH_THRESHOLD && best.f.box ? best.f.box.map((v) => v * k) : null;
    } finally { small.close(); }
  } catch { return null; }
}

/**
 * The photo cut to a portrait frame around this person's face (sharp: cut from the full-size original). Null when nobody
 * waits for it any more by the time its turn comes.
 */
function cutout(item: MediaItem, person: PersonRecord, wanted: () => boolean): Promise<HTMLCanvasElement | null> {
  const key = `${person.id}/${item.id}`; // the same photo is cut differently for each person on it
  const hit = cutouts.get(key);
  if (hit) { cutouts.delete(key); cutouts.set(key, hit); return Promise.resolve(hit); }
  return inTurn(async () => {
    const done = cutouts.get(key);
    if (done) return done;
    if (!wanted()) return null;
    const full = await openImage(item.file);
    try {
      const { sx, sy, sw, sh } = faceFrame(await faceBox(full, person), [full.width, full.height], W / H);
      const c = canvas();
      c.getContext('2d')!.drawImage(full, sx, sy, sw, sh, 0, 0, W, H);
      cutouts.set(key, c);
      if (cutouts.size > KEPT) cutouts.delete(cutouts.keys().next().value!);
      return c;
    } finally { full.close(); }
  });
}

interface Side { picture: HTMLCanvasElement; date: Date }

/** The finished picture to share: both photos, what the person is called, and how much time went by. */
async function compose(then: Side, now: Side, name: string | undefined): Promise<HTMLCanvasElement> {
  await document.fonts?.ready;
  const c = canvas(1600, 1220);
  const g = c.getContext('2d')!;
  const display = getComputedStyle(document.querySelector('h1') ?? document.body).fontFamily;
  g.fillStyle = '#111316'; g.fillRect(0, 0, c.width, c.height);
  g.textAlign = 'center';
  g.fillStyle = '#edf0f4'; g.font = `700 68px ${display}`;
  g.fillText(name ? `${name}, toen en nu` : 'Toen en nu', c.width / 2, 105, c.width - 120);
  for (const [side, label, x] of [[then, 'Toen', 60], [now, 'Nu', 820]] as const) {
    const y = 160;
    g.save();
    g.beginPath();
    if (g.roundRect) g.roundRect(x, y, W, H, 28); else g.rect(x, y, W, H);
    g.clip();
    g.drawImage(side.picture, x, y, W, H);
    const shade = g.createLinearGradient(0, y + H - 170, 0, y + H);
    shade.addColorStop(0, 'rgb(0 0 0 / 0)'); shade.addColorStop(1, 'rgb(0 0 0 / .72)');
    g.fillStyle = shade; g.fillRect(x, y + H - 170, W, 170);
    g.restore();
    g.fillStyle = '#fff'; g.font = `700 44px ${display}`; g.textAlign = 'left';
    g.fillText(`${label} · ${DAY(side.date)}`, x + 32, y + H - 38, W - 64);
  }
  g.textAlign = 'center';
  g.fillStyle = '#ffc233'; g.font = `800 66px ${display}`;
  g.fillText(laterLabel(then.date, now.date), c.width / 2, 1150);
  g.fillStyle = 'rgb(255 255 255 / .55)'; g.font = `600 28px ${display}`; g.textAlign = 'right';
  g.fillText('Mapjesmaker', c.width - 60, 1190);
  return c;
}

const asBlob = (c: HTMLCanvasElement, type: string) => new Promise<Blob>((res, rej) =>
  c.toBlob((b) => (b ? res(b) : rej(new Error('de browser kon er geen bestand van maken'))), type, 0.92));

const touch = () => window.matchMedia?.('(pointer: coarse)').matches ?? false;

/** "Then and now" for one person: the oldest and the newest photo side by side, with arrows to pick others, and a picture to share. */
export function thenNowCard(person: PersonRecord, items: MediaItem[], nameNow: () => string | undefined): HTMLElement | null {
  const pics = thenNowPics(items, app.result?.guessedDates);
  if (!pics) return null;
  let from = 0, to = pics.length - 1;

  const slot = () => h('div', { class: 'tn-frame loading' });
  const left = slot(), right = slot();
  const labelThen = h('span', {}), labelNow = h('span', {});
  const later = h('p', { class: 'tn-later', 'aria-live': 'polite' });
  const status = h('p', { class: 'muted', role: 'status' });
  const result = h('div', { class: 'tn-result' });
  let address: string | null = null;
  /** Another photo was picked: the picture made before no longer shows what is on screen. */
  const forget = () => {
    if (address) { URL.revokeObjectURL(address); made.delete(address); }
    address = null; result.replaceChildren(); status.textContent = '';
  };

  const arrows = (side: 'then' | 'now') => {
    const step = (d: number) => { if (side === 'then') from += d; else to += d; void draw(); };
    const prev = button('‹', () => step(-1), 'tn-arrow'), next = button('›', () => step(1), 'tn-arrow');
    prev.setAttribute('aria-label', `Eerdere foto voor ${side === 'then' ? 'toen' : 'nu'}`);
    next.setAttribute('aria-label', `Latere foto voor ${side === 'then' ? 'toen' : 'nu'}`);
    return { prev, next };
  };
  const thenArrows = arrows('then'), nowArrows = arrows('now');

  let drawn = 0;
  async function draw() {
    const mine = ++drawn;
    forget();
    thenArrows.prev.disabled = from === 0; thenArrows.next.disabled = from >= to - 1;
    nowArrows.prev.disabled = to <= from + 1; nowArrows.next.disabled = to === pics!.length - 1;
    labelThen.textContent = `Toen · ${DAY(pics![from].takenAt!)}`; labelNow.textContent = `Nu · ${DAY(pics![to].takenAt!)}`;
    later.textContent = laterLabel(pics![from].takenAt!, pics![to].takenAt!);
    await Promise.all(([[left, pics![from]], [right, pics![to]]] as const).map(async ([place, item]) => {
      place.classList.add('loading');
      const c = await cutout(item, person, () => mine === drawn).catch(() => blank('Foto niet te laten zien'));
      if (mine !== drawn || !c) return; // another photo was picked meanwhile
      const shown = canvas();
      shown.getContext('2d')!.drawImage(c, 0, 0);
      shown.setAttribute('role', 'img');
      shown.setAttribute('aria-label', `Foto van ${DAY(item.takenAt!)}`);
      place.replaceChildren(shown);
      place.classList.remove('loading');
    }));
  }

  const save = button('Bewaar als plaatje', async () => {
    save.disabled = true; forget(); status.textContent = 'Het plaatje wordt gemaakt…';
    const mine = drawn;
    try {
      const [then, now] = await Promise.all([pics[from], pics[to]].map(async (item) =>
        ({ picture: (await cutout(item, person, () => true))!, date: item.takenAt! })));
      const picture = await compose(then, now, nameNow());
      const title = nameNow() ? `Toen en nu ${sanitizeName(nameNow()!)}` : 'Toen en nu';
      const file = new File([await asBlob(picture, 'image/jpeg')], `${title}.jpg`, { type: 'image/jpeg' });
      if (mine !== drawn) return;
      address = URL.createObjectURL(file); made.add(address);
      h('a', { href: address, download: file.name }).click();
      offer(file, picture);
    } catch (e) {
      status.textContent = `Het plaatje maken lukte niet: ${(e as Error).message || 'een van de foto’s kan niet gelezen worden'}.`;
    } finally { save.disabled = false; }
  }, 'btn primary');

  /** The made picture on screen, with every way this browser has to get it somewhere else. */
  function offer(file: File, picture: HTMLCanvasElement) {
    const actions = h('div', { class: 'row' }, h('a', { class: 'btn', href: address!, download: file.name }, 'Nog eens downloaden'));
    if (canShareFile(file)) actions.append(button('Delen', async () => {
      if (await shareFile(file, 'Toen en nu') === 'failed') status.textContent = 'Delen lukte niet. Het plaatje staat bij je downloads, van daaruit kun je het versturen.';
    }, 'btn'));
    if (canCopyImage()) actions.append(button('Kopieer plaatje', async () => {
      const done = await copyImage(asBlob(picture, 'image/png'));
      status.textContent = done === 'copied' ? 'Gekopieerd: plak het in een bericht of mail.' : 'Kopiëren lukte niet. Gebruik het gedownloade plaatje.';
    }, 'btn'));
    result.replaceChildren(h('img', { src: address!, alt: 'Het plaatje met toen en nu' }), actions);
    status.textContent = `Klaar: het plaatje staat bij je downloads.${touch() ? ' Staat het daar niet? Houd je vinger op het plaatje om het te bewaren.' : ''}${canShareFile(file) ? '' : ' Delen kan niet vanuit deze browser; verstuur het gedownloade plaatje.'}`;
  }

  const el = h('section', { class: 'card tn' },
    h('h2', {}, 'Toen en nu'),
    h('p', { class: 'muted' }, 'Dezelfde persoon, jaren later. Met de pijltjes kies je een andere foto. Het plaatje maak je op je eigen apparaat.'),
    h('div', { class: 'tn-pair' },
      h('figure', { class: 'tn-side' }, left, h('figcaption', {}, thenArrows.prev, labelThen, thenArrows.next)),
      h('figure', { class: 'tn-side' }, right, h('figcaption', {}, nowArrows.prev, labelNow, nowArrows.next))),
    later,
    h('div', { class: 'row' }, save), status, result);
  void draw();
  return el;
}
