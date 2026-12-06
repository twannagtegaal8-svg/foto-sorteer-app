import type { FaceGroup } from '../pipeline/analyze';
import type { Relation } from '../types';
import { button, h } from './dom';

export function peopleScreen(opts: {
  group: FaceGroup; files: Map<string, File>; remaining: number;
  onAnswer: (r: Relation) => void; onSkip: () => void; onDone: () => void;
}): HTMLElement {
  const samples = opts.group.itemIds.map((id) => opts.files.get(id)!).filter((f) => f.type.startsWith('image/')).slice(0, 3);
  const urls = samples.map((f) => URL.createObjectURL(f));
  const imgs = urls.map((u) => h('img', { src: u, class: 'sample', alt: '' }));
  imgs.forEach((i) => i.addEventListener('load', () => URL.revokeObjectURL(i.src), { once: true }));
  return h('section', {},
    h('h2', {}, `Ik zie dezelfde persoon in ${opts.group.itemIds.length} foto’s en video’s`),
    h('p', {}, 'Op deze voorbeelden komt hij of zij steeds terug. Is dit familie?'),
    h('div', { class: 'samples' }, ...imgs),
    h('div', { class: 'row' },
      button('Ja, familie', () => opts.onAnswer('familie'), 'primary'),
      button('Vriend', () => opts.onAnswer('vriend')),
      button('Nee', () => opts.onAnswer('nee')),
      button('Overslaan', opts.onSkip)),
    h('p', { class: 'muted' }, `Nog ${opts.remaining} te gaan.`),
    button('Klaar met vragen', opts.onDone, 'link'));
}
