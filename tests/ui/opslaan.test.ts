// @vitest-environment jsdom
import 'fake-indexeddb/auto';
import { vi } from 'vitest';
const ask = vi.fn(async (_o?: unknown) => false);
vi.mock('../../src/ui/confirm', () => ({ askConfirm: (o: unknown) => ask(o) }));
const { app, resetAll } = await import('../../src/ui/store');
const { stepOpslaan } = await import('../../src/ui/views/opslaan');

function load() {
  const item = { id: 'm0', kind: 'photo' as const, name: 'a.jpg', file: new File(['x'], 'a.jpg'), takenAt: new Date(2024, 5, 1), gps: null };
  app.result = { items: [item], trips: [], contentLabels: new Map([['m0', null]]), faceGroups: [], embeddings: new Map(), screenshots: new Set(), warnings: { undecodable: 0, contentOff: false, facesOff: false, dateFromFile: 0 }, home: null, homeKnown: false };
  app.entries = [{ itemId: 'm0', dirs: ['Foto’s 2024', 'Foto’s Overig'], fileName: 'a.jpg' }];
  app.step = 'opslaan';
}
const anew = (el: HTMLElement) => [...el.querySelectorAll('button')].find((b) => b.textContent === 'Nieuwe foto’s sorteren')!;

beforeEach(() => { resetAll(); ask.mockReset(); });

test('Nieuwe foto’s sorteren vraagt eerst om bevestiging zolang er niets bewaard is', async () => {
  load();
  const el = await stepOpslaan();
  ask.mockResolvedValueOnce(false);
  anew(el).click(); await new Promise((r) => setTimeout(r, 10));
  expect(ask).toHaveBeenCalledTimes(1);
  expect(app.result).not.toBeNull(); // annuleren laat de sortering staan
});
test('na bevestigen begint hij opnieuw', async () => {
  load();
  const el = await stepOpslaan();
  ask.mockResolvedValueOnce(true);
  anew(el).click(); await new Promise((r) => setTimeout(r, 10));
  expect(app.result).toBeNull();
  expect(app.step).toBe('kiezen');
});
