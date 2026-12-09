// @vitest-environment jsdom
import 'fake-indexeddb/auto';
import { peopleTab } from '../../src/ui/views/peopleTab';

test('het beheer van het geheugen staat ingeklapt achter één kop; woonplaats en mappen blijven direct zichtbaar', async () => {
  const el = await peopleTab();
  const manage = el.querySelector<HTMLDetailsElement>('details.manage')!;
  expect(manage).not.toBeNull();
  expect(manage.open).toBe(false);
  expect(manage.textContent).toMatch(/Wis het fotogeheugen/);
  expect(manage.textContent).toMatch(/Geheugen bewaren als bestand/);
  const direct = [...el.children].filter((c) => c !== manage).map((c) => c.textContent).join(' ');
  expect(direct).toMatch(/Je woonplaats/);
  expect(direct).toMatch(/Geleerde mappen/);
  expect(direct).not.toMatch(/Wis het fotogeheugen/);
});
