// @vitest-environment jsdom
import { contactTab } from '../../src/ui/views/contactTab';

test('keuzemenu "waar gaat het over" staat in het formulier, met label en lege standaardkeuze', () => {
  const page = contactTab();
  const select = page.querySelector<HTMLSelectElement>('select#c-topic');
  expect(select).not.toBeNull();
  expect(page.querySelector('label[for="c-topic"]')?.textContent).toMatch(/waar gaat/i);
  const opts = [...select!.options].map((o) => [o.value, o.textContent]);
  expect(opts[0][0]).toBe('');
  expect(opts.map((o) => o[0])).toEqual(['', 'vraag', 'fout', 'idee', 'samenwerking', 'anders']);
  expect(select!.value).toBe('');
});
