import { h } from './dom';
import { icon } from './icons';

/**
 * The questions and remarks about a sorting (where do you live, remove the screenshots, a few files without a date…)
 * in one block instead of one card each, so the folders and photos stay in view. Null when there is nothing to say.
 */
export function attention(items: (HTMLElement | null)[], opts: { open: boolean; onToggle: (open: boolean) => void }): HTMLElement | null {
  const list = items.filter((i): i is HTMLElement => !!i);
  if (!list.length) return null;
  const el = h('details', { class: 'attention', ...(opts.open ? { open: '' } : {}) },
    h('summary', {}, icon('info'), h('b', {}, 'Nog even kijken'), h('span', { class: 'count' }, String(list.length))),
    h('div', { class: 'attention-list' }, ...list));
  el.addEventListener('toggle', () => opts.onToggle((el as HTMLDetailsElement).open));
  return el;
}
