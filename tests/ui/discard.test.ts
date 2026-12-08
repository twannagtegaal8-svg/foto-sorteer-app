// @vitest-environment jsdom
import 'fake-indexeddb/auto';
import type { Sorting } from '../../src/history/history';

const ask = vi.fn<(o: { title: string; text: string; cancel: string; ok: string }) => Promise<boolean>>();
vi.mock('../../src/ui/confirm', () => ({ askConfirm: (o: never) => ask(o) }));

const { app, beginRun, resetAll } = await import('../../src/ui/store');
const { continueFromEarlier } = await import('../../src/ui/discard');

const earlier = { id: 's1', savedAt: 1, mode: 'zip', count: 3, folders: [] } as unknown as Sorting;
const oldResult = () => ({ items: [], entries: [] }) as never;

beforeEach(() => { resetAll(); ask.mockReset(); location.hash = ''; });

test('zonder lopende analyse en zonder onbewaard werk gebeurt er geen vraag', async () => {
  await continueFromEarlier(earlier);
  expect(ask).not.toHaveBeenCalled();
  expect(app.continueFrom).toBe(earlier);
  expect(location.hash).toBe('#sorteren');
});
test('tijdens een analyse verschijnt het venster met de gevraagde tekst en knoppen', async () => {
  beginRun(); ask.mockResolvedValue(false);
  await continueFromEarlier(earlier);
  expect(ask).toHaveBeenCalledTimes(1);
  expect(ask.mock.calls[0][0]).toMatchObject({
    text: 'Er wordt momenteel een analyse uitgevoerd. Als je doorgaat, wordt deze afgebroken. Weet je zeker dat je een nieuwe sortering wilt starten?',
    cancel: 'Annuleren', ok: 'Analyse afbreken en doorgaan',
  });
});
test('Annuleren laat de lopende analyse volledig intact', async () => {
  const run = beginRun();
  app.files = [new File(['x'], 'a.jpg')]; app.step = 'bezig'; app.notice = null;
  ask.mockResolvedValue(false);
  await continueFromEarlier(earlier);
  expect(run.ctrl.signal.aborted).toBe(false);
  expect(app.ctrl).toBe(run.ctrl);
  expect(app.files).toHaveLength(1);
  expect(app.step).toBe('bezig');
  expect(app.continueFrom).toBeNull();
  expect(location.hash).toBe('');
});
test('Doorgaan breekt de analyse af en laat geen controller of oude bestanden achter', async () => {
  const run = beginRun();
  app.files = [new File(['x'], 'a.jpg')]; app.step = 'bezig';
  ask.mockResolvedValue(true);
  await continueFromEarlier(earlier);
  expect(run.ctrl.signal.aborted).toBe(true);
  expect(app.ctrl).toBeNull();
  expect(app.files).toHaveLength(0);
  expect(app.result).toBeNull();
  expect(app.step).toBe('kiezen');
  expect(app.continueFrom).toBe(earlier);
  expect(location.hash).toBe('#sorteren');
});
test('is de analyse klaar terwijl het venster openstaat, dan wordt het onbewaarde resultaat niet zonder vraag weggegooid', async () => {
  const run = beginRun();
  // “abort and continue” is answered just as the analysis finishes; the follow-up question about the unsaved result gets a no
  ask.mockImplementationOnce(async () => { run.finish(); app.result = oldResult(); return true; });
  ask.mockResolvedValueOnce(false);
  await continueFromEarlier(earlier);
  expect(ask).toHaveBeenCalledTimes(2);
  expect(ask.mock.calls[1][0].title).toBe('Sortering sluiten?');
  expect(app.result).not.toBeNull(); // the person said no to losing it
  expect(app.continueFrom).toBeNull();
});
test('bestaand gedrag: onbewaard resultaat zonder analyse vraagt nog steeds om bevestiging', async () => {
  app.result = oldResult();
  ask.mockResolvedValueOnce(false);
  await continueFromEarlier(earlier);
  expect(ask).toHaveBeenCalledTimes(1);
  expect(ask.mock.calls[0][0].title).toBe('Sortering sluiten?');
  expect(app.continueFrom).toBeNull();
  ask.mockResolvedValueOnce(true);
  await continueFromEarlier(earlier);
  expect(app.continueFrom).toBe(earlier);
  expect(app.result).toBeNull();
});
