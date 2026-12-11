import { MATCH_THRESHOLD, personSimilarity } from '../../people/faces';
import { faceFrame, laterLabel } from '../../people/thenNow';
import { decodeImage, openImage } from '../../media/frames';
import type { MediaItem, PersonRecord } from '../../types';
import { button, h } from '../dom';
import { app, onDiscard } from '../store';

/** Size of one picture in the "then and now" image. */
const W = 720, H = 900;
const DAY = (d: Date) => d.toLocaleDateString('nl-NL', { day: 'numeric', month: 'long', year: 'numeric' });

/** The cut-out of each photo, kept so flipping back and forth does not look at the same photo twice. */
const frames = new Map<string, Promise<HTMLCanvasElement>>();
onDiscard(() => frames.clear());

const blank = (text: string) => {
  const c = document.createElement('canvas'); c.width = W; c.height = H;
  const g = c.getContext('2d')!;
  g.fillStyle = '#1e2227'; g.fillRect(0, 0, W, H);
  g.fillStyle = '#a3acb9'; g.font = '32px system-ui, sans-serif'; g.textAlign = 'center'; g.fillText(text, W / 2, H / 2);
  return c;
};

/** The photo cut to a portrait frame around this person's face (sharp: cut from the full-size original). */
async function frameOf(item: MediaItem, person: PersonRecord): Promise<HTMLCanvasElement> {
  try {
    const small = await decodeImage(item.file);
    if (!small) return blank('Foto niet te laten zien');
    let box: number[] | null = null;
    if (!app.faces.isDisabled?.()) {
      const found = (await app.faces.faces(small)).map((f) => ({ f, s: personSimilarity(f.embedding, person) })).sort((a, b) => b.s - a.s)[0];
      if (found && found.s >= MATCH_THRESHOLD && found.f.box) box = found.f.box;
    }
    const full = await openImage(item.file);
    try {
      const k = full.width / small.width;
      const { sx, sy, sw, sh } = faceFrame(box && box.map((v) => v * k), [full.width, full.height], W / H);
      const c = document.createElement('canvas'); c.width = W; c.height = H;
      c.getContext('2d')!.drawImage(full, sx, sy, sw, sh, 0, 0, W, H);
      return c;
    } finally { full.close(); small.close(); }
  } catch { return blank('Foto niet te laten zien'); }
}
const frame = (item: MediaItem, person: PersonRecord) => {
  let p = frames.get(item.id);
  if (!p) { p = frameOf(item, person); frames.set(item.id, p); }
  return p;
};

/** The finished picture to share: both photos, what the person is called, and how much time went by. */
async function compose(pair: [MediaItem, MediaItem], name: string | undefined, person: PersonRecord): Promise<Blob> {
  const [then, now] = pair;
  const c = document.createElement('canvas'); c.width = 1600; c.height = 1220;
  const g = c.getContext('2d')!;
  const display = getComputedStyle(document.querySelector('h1') ?? document.body).fontFamily;
  g.fillStyle = '#111316'; g.fillRect(0, 0, c.width, c.height);
  g.textAlign = 'center';
  g.fillStyle = '#edf0f4'; g.font = `700 68px ${display}`;
  g.fillText(name ? `${name}, toen en nu` : 'Toen en nu', c.width / 2, 105);
  const sides: [MediaItem, string, number][] = [[then, 'Toen', 60], [now, 'Nu', 820]];
  for (const [item, label, x] of sides) {
    const y = 160;
    g.save();
    g.beginPath(); g.roundRect(x, y, W, H, 28); g.clip();
    g.drawImage(await frame(item, person), x, y, W, H);
    const shade = g.createLinearGradient(0, y + H - 170, 0, y + H);
    shade.addColorStop(0, 'rgb(0 0 0 / 0)'); shade.addColorStop(1, 'rgb(0 0 0 / .72)');
    g.fillStyle = shade; g.fillRect(x, y + H - 170, W, 170);
    g.restore();
    g.fillStyle = '#fff'; g.font = `700 44px ${display}`; g.textAlign = 'left';
    g.fillText(`${label} · ${DAY(item.takenAt!)}`, x + 32, y + H - 38);
  }
  g.textAlign = 'center';
  g.fillStyle = '#ffc233'; g.font = `800 66px ${display}`;
  g.fillText(laterLabel(then.takenAt!, now.takenAt!), c.width / 2, 1150);
  g.fillStyle = 'rgb(255 255 255 / .55)'; g.font = `600 28px ${display}`; g.textAlign = 'right';
  g.fillText('Mapjesmaker', c.width - 60, 1190);
  return new Promise((res, rej) => c.toBlob((b) => (b ? res(b) : rej(new Error('Het plaatje maken lukte niet'))), 'image/jpeg', 0.92));
}

/** "Then and now" for one person: the oldest and the newest photo side by side, with arrows to pick others, and a picture to share. */
export function thenNowCard(person: PersonRecord, items: MediaItem[], nameNow: () => string | undefined): HTMLElement | null {
  const pics = items.filter((i) => i.kind === 'photo' && i.takenAt);
  if (pics.length < 2 || pics.at(-1)!.takenAt!.getTime() - pics[0].takenAt!.getTime() < 30 * 86_400_000) return null;
  let from = 0, to = pics.length - 1;

  const slot = () => h('div', { class: 'tn-frame' });
  const left = slot(), right = slot();
  const labelThen = h('span', {}), labelNow = h('span', {});
  const later = h('p', { class: 'tn-later', 'aria-live': 'polite' });
  const status = h('p', { class: 'muted', role: 'status' });
  const arrows = (side: 'then' | 'now') => {
    const step = (d: number) => { if (side === 'then') from += d; else to += d; draw(); };
    const prev = button('‹', () => step(-1), 'tn-arrow'), next = button('›', () => step(1), 'tn-arrow');
    prev.setAttribute('aria-label', `Eerdere foto voor ${side === 'then' ? 'toen' : 'nu'}`);
    next.setAttribute('aria-label', `Latere foto voor ${side === 'then' ? 'toen' : 'nu'}`);
    return { prev, next };
  };
  const thenArrows = arrows('then'), nowArrows = arrows('now');

  let drawn = 0;
  async function draw() {
    const mine = ++drawn;
    thenArrows.prev.disabled = from === 0; thenArrows.next.disabled = from >= to - 1;
    nowArrows.prev.disabled = to <= from + 1; nowArrows.next.disabled = to === pics.length - 1;
    labelThen.textContent = `Toen · ${DAY(pics[from].takenAt!)}`; labelNow.textContent = `Nu · ${DAY(pics[to].takenAt!)}`;
    later.textContent = laterLabel(pics[from].takenAt!, pics[to].takenAt!);
    const [a, b] = await Promise.all([frame(pics[from], person), frame(pics[to], person)]);
    if (mine !== drawn) return; // another photo was picked meanwhile
    for (const [slotEl, c] of [[left, a], [right, b]] as const) {
      const shown = document.createElement('canvas'); shown.width = W; shown.height = H;
      shown.getContext('2d')!.drawImage(c, 0, 0);
      slotEl.replaceChildren(shown);
    }
  }

  const save = button('Bewaar als plaatje', async () => {
    save.disabled = true; status.textContent = 'Het plaatje wordt gemaakt…';
    try {
      const blob = await compose([pics[from], pics[to]], nameNow(), person);
      const file = new File([blob], `Toen en nu${nameNow() ? ` ${nameNow()}` : ''}.jpg`, { type: 'image/jpeg' });
      const url = URL.createObjectURL(blob);
      h('a', { href: url, download: file.name }).click();
      setTimeout(() => URL.revokeObjectURL(url), 5000);
      status.textContent = 'Klaar: het plaatje staat in je downloads.';
      share.hidden = !navigator.canShare?.({ files: [file] });
      shared = file;
    } catch (e) { status.textContent = (e as Error).message; } finally { save.disabled = false; }
  }, 'btn primary');
  let shared: File | null = null;
  const share = button('Delen', async () => { if (shared) await navigator.share({ files: [shared], title: 'Toen en nu' }).catch(() => undefined); }, 'btn');
  share.hidden = true;

  const el = h('section', { class: 'card tn' },
    h('h2', {}, 'Toen en nu'),
    h('p', { class: 'muted' }, 'Dezelfde persoon, jaren later. Met de pijltjes kies je een andere foto. Het plaatje maak je op je eigen apparaat.'),
    h('div', { class: 'tn-pair' },
      h('figure', { class: 'tn-side' }, left, h('figcaption', {}, thenArrows.prev, labelThen, thenArrows.next)),
      h('figure', { class: 'tn-side' }, right, h('figcaption', {}, nowArrows.prev, labelNow, nowArrows.next))),
    later,
    h('div', { class: 'row' }, save, share), status);
  void draw();
  return el;
}
