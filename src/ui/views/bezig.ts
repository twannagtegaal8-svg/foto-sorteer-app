import { button, h } from '../dom';
import { app } from '../store';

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
  const loader = h('div', { class: 'loader', 'aria-hidden': 'true' },
    h('i', { class: 'drip d1' }), h('i', { class: 'drip d2' }), h('i', { class: 'drip d3' }), h('b', { class: 'lf' }));
  return h('div', {},
    loader,
    h('h2', {}, 'Mapjes bekijkt je bestanden'),
    count, bar, sub,
    h('div', { class: 'row' }, button('Stoppen', () => app.ctrl?.abort(), 'btn')));
}
