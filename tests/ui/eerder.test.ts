// @vitest-environment jsdom
import 'fake-indexeddb/auto';
import { HistoryStore } from '../../src/history/history';
import { app } from '../../src/ui/store';
import { eerderTab } from '../../src/ui/views/eerder';

const folders = (n: number) => Array.from({ length: n }, (_, i) => ({ dirs: ['Foto’s 2025', `Map ${i}`] as [string, string], count: 3, thumbs: [] }));
async function withFolders(n: number) {
  app.history = new HistoryStore(`h-${Math.random()}`);
  await app.history.save({ id: 'a', savedAt: Date.now(), count: n * 3, mode: 'zip', folders: folders(n) } as never);
  return eerderTab();
}
const visible = (el: HTMLElement) => [...el.querySelectorAll<HTMLElement>('.shelf li')].filter((li) => !li.hidden).length;

test('een sortering met weinig mappen toont ze allemaal, zonder knop', async () => {
  const el = await withFolders(5);
  expect(visible(el)).toBe(5);
  expect([...el.querySelectorAll('button')].some((b) => /Toon alle/.test(b.textContent ?? ''))).toBe(false);
});
test('een sortering met veel mappen toont er zes en een knop voor de rest', async () => {
  const el = await withFolders(11);
  expect(visible(el)).toBe(6);
  const more = [...el.querySelectorAll('button')].find((b) => /Toon alle 11 mappen/.test(b.textContent ?? ''))!;
  expect(more).toBeTruthy();
  more.click();
  expect(visible(el)).toBe(11);
  expect(more.textContent).toMatch(/Toon minder/);
  more.click();
  expect(visible(el)).toBe(6);
});
