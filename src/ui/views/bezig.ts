import { button, h } from '../dom';
import { kindOf } from '../../pipeline/analyze';
import { app } from '../store';
import { tinyPreview } from '../thumbs';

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

export async function stepBezig(): Promise<HTMLElement> {
  const fill = h('i', {});
  const bar = h('div', { class: 'bar', role: 'progressbar', 'aria-valuemin': '0', 'aria-valuemax': '100', 'aria-valuenow': '0', 'aria-label': 'Voortgang' }, fill);
  const count = h('p', { class: 'big-n', role: 'status' }, 'Voorbereiden…');
  const sub = h('p', { class: 'muted' }, 'De eerste keer downloadt Mapjes de herkenningsmodellen (ongeveer 100 MB). Dat gebeurt één keer; daarna zijn ze opgeslagen in je browser.');
  const started = Date.now();
  app.onProgress = (d, t) => {
    const pct = t ? Math.round((d / t) * 100) : 0;
    fill.style.width = `${pct}%`; bar.setAttribute('aria-valuenow', String(pct));
    count.textContent = `${d} van ${t} bekeken`;
    const secs = (Date.now() - started) / 1000;
    const left = d > 0 && d < t ? Math.max(1, Math.round((secs / d) * (t - d))) : 0;
    sub.textContent = left ? `Nog ongeveer ${left > 90 ? Math.round(left / 60) + ' minuten' : left + ' seconden'}. Je kunt dit tabblad open laten staan.` : 'Bijna klaar…';
  };
  const drips = [h('i', { class: 'drip d1' }), h('i', { class: 'drip d2' }), h('i', { class: 'drip d3' })];
  const loader = h('div', { class: 'loader', 'aria-hidden': 'true' }, ...drips, h('b', { class: 'lf' }));
  fallingPhotos(drips);
  return h('div', {},
    loader,
    h('h2', {}, 'Mapjes bekijkt je bestanden'),
    count, bar, sub,
    h('div', { class: 'row' }, button('Stoppen', () => app.ctrl?.abort(), 'btn')));
}
