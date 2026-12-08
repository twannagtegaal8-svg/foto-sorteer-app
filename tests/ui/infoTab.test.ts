// @vitest-environment jsdom
import { infoTab } from '../../src/ui/views/infoTab';

const visible = (el: HTMLElement) => [...el.querySelectorAll<HTMLElement>('details.faq')].filter((d) => !d.hidden);
const type = (el: HTMLElement, v: string) => {
  const i = el.querySelector<HTMLInputElement>('input.faq-find')!;
  i.value = v; i.dispatchEvent(new Event('input'));
};

test('zonder zoekterm staan alle vragen er', () => {
  const el = infoTab();
  expect(visible(el).length).toBeGreaterThan(10);
});
test('zoeken filtert op vraag en antwoord, zonder hoofdletter- of accentverschil', () => {
  const el = infoTab();
  const all = visible(el).length;
  type(el, 'TELEFOON');
  const n = visible(el).length;
  expect(n).toBeGreaterThan(0);
  expect(n).toBeLessThan(all);
  expect(visible(el).every((d) => /telefoon/i.test(d.textContent ?? ''))).toBe(true);
});
test('geen treffers: toont een melding; wissen brengt alles terug', () => {
  const el = infoTab();
  const all = visible(el).length;
  type(el, 'qqqqzzzz');
  expect(visible(el).length).toBe(0);
  expect(el.querySelector<HTMLElement>('.faq-none')!.hidden).toBe(false);
  type(el, '');
  expect(visible(el).length).toBe(all);
  expect(el.querySelector<HTMLElement>('.faq-none')!.hidden).toBe(true);
});
