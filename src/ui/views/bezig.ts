import { button, h } from '../dom';
import { kindOf } from '../../pipeline/analyze';
import { icon } from '../icons';
import { app } from '../store';
import { tinyPreview } from '../thumbs';
import { plural } from '../words';

/** The photos falling into the folder are the person's own: each fall shows the next photo of the batch. */
function fallingPhotos(drips: HTMLElement[]) {
  const photos = app.files.filter((f) => kindOf(f) === 'photo');
  if (!photos.length) return; // only videos or nothing readable: keep the plain coloured pictures
  let next = 0;
  const show = async (drip: HTMLElement) => {
    // Try the following photos until one can be shown (some formats, like HEIC, cannot be decoded here).
    for (let tries = 0; tries < 5; tries++) {
      const url = await tinyPreview(photos[next++ % photos.length]);
      if (!url) continue;
      const old = drip.dataset.url;
      drip.dataset.url = url;
      drip.style.background = `center / cover url("${url}")`;
      if (old) URL.revokeObjectURL(old);
      return;
    }
  };
  for (const d of drips) {
    void show(d);
    // A new photo takes over each time the old one has faded out at the bottom of its fall.
    d.addEventListener('animationiteration', () => { if (d.isConnected) void show(d); });
  }
}

/** The screen of the analysis that is running, so looking at another tab and coming back keeps its progress. */
let running: { ctrl: AbortController | null; el: HTMLElement } | null = null;

export async function stepBezig(): Promise<HTMLElement> {
  if (running && running.ctrl === app.ctrl) return running.el;
  const fill = h('i', {});
  const bar = h('div', { class: 'bar', role: 'progressbar', 'aria-valuemin': '0', 'aria-valuemax': '100', 'aria-valuenow': '0', 'aria-label': 'Voortgang' }, fill);
  const count = h('p', { class: 'big-n', role: 'status' }, 'Voorbereiden…');
  const sub = h('p', { class: 'muted' }, 'De eerste keer downloadt Mapjesmaker de herkenningsmodellen (ongeveer 100 MB). Dat gebeurt één keer; daarna zijn ze opgeslagen in je browser.');
  const started = Date.now();
  app.onProgress = (d, t) => {
    const pct = t ? Math.round((d / t) * 100) : 0;
    fill.style.width = `${pct}%`; bar.setAttribute('aria-valuenow', String(pct));
    count.textContent = `${d} van ${t} bekeken`;
    const secs = (Date.now() - started) / 1000;
    const left = d > 0 && d < t ? Math.max(1, Math.round((secs / d) * (t - d))) : 0;
    sub.textContent = left ? `Nog ongeveer ${left > 90 ? `${Math.round(left / 60)} minuten` : plural(left, 'seconde', 'seconden')}. Je kunt dit tabblad open laten staan.` : 'Bijna klaar…';
  };
  app.onStage = () => { count.textContent = 'Gezichten bij elkaar zoeken…'; sub.textContent = 'Dit duurt even bij veel foto’s met mensen erop. Je kunt dit tabblad open laten staan.'; };
  const drips = [h('i', { class: 'drip d1' }), h('i', { class: 'drip d2' }), h('i', { class: 'drip d3' })];
  const loader = h('div', { class: 'loader', 'aria-hidden': 'true' }, ...drips, h('b', { class: 'lf' }));
  fallingPhotos(drips);

  // Mapjesmaker comes with suggestions while it looks: screenshots rarely belong in a photo collection.
  const shotText = h('p', {});
  const shotYes = button('Ja, verwijder ze', () => choose('remove'), 'btn sm danger');
  const shotNo = button('Nee, laat ze staan', () => choose('keep'), 'btn sm');
  /** Words that differ between one screenshot and more of them. */
  const words = () => (found === 1
    ? { gone: 'De screenshot wordt verwijderd', stays: 'De screenshot blijft staan.', ask: ' Wil je hem verwijderen? Hij komt dan niet in de nieuwe mappen.', yes: 'Ja, verwijder hem', no: 'Nee, laat hem staan' }
    : { gone: 'De screenshots worden verwijderd', stays: 'De screenshots blijven staan.', ask: ' Wil je ze verwijderen? Ze komen dan niet in de nieuwe mappen.', yes: 'Ja, verwijder ze', no: 'Nee, laat ze staan' });
  const shotCard = h('div', { class: 'suggest', role: 'status', hidden: '' }, icon('info'), shotText, shotYes, shotNo);
  let found = 0;
  const paint = () => {
    const w = words();
    shotYes.textContent = w.yes; shotNo.textContent = w.no;
    if (app.screenshotChoice === 'remove') {
      shotText.replaceChildren(h('b', {}, 'Goed.'), ` ${w.gone} zodra Mapjesmaker klaar is. Je originelen blijven staan.`);
    } else if (app.screenshotChoice === 'keep') {
      shotText.replaceChildren(h('b', {}, 'Oké.'), ` ${w.stays}`);
    } else {
      shotText.replaceChildren(h('b', {}, found === 1 ? 'Mapjesmaker zag al 1 screenshot.' : `Mapjesmaker zag al ${found} screenshots.`), w.ask);
    }
    shotYes.hidden = shotNo.hidden = !!app.screenshotChoice;
    shotCard.hidden = found === 0;
  };
  function choose(c: 'remove' | 'keep') { app.screenshotChoice = c; paint(); }
  app.onScreenshots = (n) => { found = n; paint(); };
  const el = h('div', { class: 'page working card' },
    loader,
    h('h1', {}, 'Mapjesmaker bekijkt je bestanden'),
    count, bar, sub, shotCard,
    h('div', { class: 'row center' }, button('Stoppen', () => app.ctrl?.abort(), 'btn')));
  running = { ctrl: app.ctrl, el };
  return el;
}
