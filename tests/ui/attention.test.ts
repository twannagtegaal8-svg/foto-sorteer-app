// @vitest-environment jsdom
import { attention } from '../../src/ui/attention';
import { h } from '../../src/ui/dom';

const item = (t: string) => h('div', { class: 'banner info' }, t);

test('zonder punten komt er niets', () => {
  expect(attention([null, null], { open: true, onToggle: () => {} })).toBeNull();
});
test('alle punten staan in één blok met het aantal in de kop', () => {
  const el = attention([item('a'), null, item('b'), item('c')], { open: true, onToggle: () => {} })!;
  expect(el.tagName).toBe('DETAILS');
  expect(el.querySelector('summary')!.textContent).toMatch(/Nog even kijken/);
  expect(el.querySelector('summary')!.textContent).toMatch(/3/);
  expect(el.querySelectorAll('.banner').length).toBe(3);
});
test('open of dicht volgens de keuze, en wijzigingen worden doorgegeven', () => {
  const calls: boolean[] = [];
  const el = attention([item('a')], { open: false, onToggle: (o) => calls.push(o) })!;
  expect((el as HTMLDetailsElement).open).toBe(false);
  (el as HTMLDetailsElement).open = true;
  el.dispatchEvent(new Event('toggle'));
  expect(calls).toEqual([true]);
});
