// @vitest-environment jsdom
import 'fake-indexeddb/auto';
import type { AnalysisResult } from '../../src/pipeline/analyze';

const control: { resolve?: (r: AnalysisResult) => void; reject?: (e: unknown) => void; signal?: AbortSignal; calls: number } = { calls: 0 };
vi.mock('../../src/pipeline/analyze', async (orig) => ({
  ...(await orig<typeof import('../../src/pipeline/analyze')>()),
  analyzeAll: (_f: File[], _d: unknown, opts: { signal: AbortSignal }) => new Promise<AnalysisResult>((res, rej) => {
    control.calls++; control.signal = opts.signal; control.resolve = res; control.reject = rej;
  }),
}));

const { app, resetAll } = await import('../../src/ui/store');
const { startAnalysis } = await import('../../src/ui/views/kiezen');

const result = (): AnalysisResult => ({
  items: [{ id: 'm0', kind: 'photo', name: 'a.jpg', file: new File(['x'], 'a.jpg'), takenAt: new Date(2024, 5, 1), gps: null }],
  trips: [], contentLabels: new Map([['m0', null]]), faceGroups: [], embeddings: new Map(), screenshots: new Set(),
  warnings: { undecodable: 0, contentOff: false, facesOff: false, dateFromFile: 0 }, home: null, homeKnown: false,
});
const tick = () => new Promise((r) => setTimeout(r, 10));
const files = () => [new File(['x'], 'a.jpg')];

beforeEach(() => { resetAll(); control.calls = 0; });

test('een analyse die klaar is nadat de gebruiker is begonnen aan iets nieuws, zet geen oud resultaat of scherm terug', async () => {
  const run = startAnalysis(files());
  expect(app.step).toBe('bezig');
  resetAll(); // for instance “Nieuwe foto’s hierbij sorteren” from the earlier sortings
  expect(control.signal!.aborted).toBe(true);
  control.resolve!(result()); // the old analysis finishes anyway
  await run;
  expect(app.result).toBeNull();
  expect(app.step).toBe('kiezen');
  expect(app.notice).toBeNull();
});
test('een afgebroken analyse na een reset toont geen “Gestopt”-melding en laat de nieuwe analyse met rust', async () => {
  const oud = startAnalysis(files());
  const oudControl = { ...control };
  resetAll();
  const nieuw = startAnalysis(files()); // a new one starts right away
  const nieuwCtrl = app.ctrl!;
  oudControl.reject!(Object.assign(new Error('stop'), { name: 'AbortError' }));
  await oud;
  expect(app.step).toBe('bezig'); // still the new analysis' screen
  expect(app.notice).toBeNull();
  expect(app.ctrl).toBe(nieuwCtrl); // Stoppen still works for the new one
  control.resolve!(result());
  await nieuw;
  expect(app.result?.items).toHaveLength(1);
  expect(app.step).toBe('controleren');
  expect(app.ctrl).toBeNull();
});
test('Stoppen door de gebruiker toont nog steeds de melding en brengt je terug naar Kiezen', async () => {
  const run = startAnalysis(files());
  app.ctrl!.abort(); // the Stoppen button
  control.reject!(Object.assign(new Error('stop'), { name: 'AbortError' }));
  await run;
  expect(app.step).toBe('kiezen');
  expect(app.notice?.text).toMatch(/Gestopt/);
  expect(app.ctrl).toBeNull();
});
test('een gewone analyse loopt gewoon door naar controleren', async () => {
  const run = startAnalysis(files());
  control.resolve!(result());
  await run;
  expect(app.step).toBe('controleren');
  expect(app.result?.items).toHaveLength(1);
});
test('een mislukte analyse geeft een foutmelding in gewoon Nederlands', async () => {
  const run = startAnalysis(files());
  control.reject!(new Error('geheugen vol'));
  await run;
  expect(app.step).toBe('kiezen');
  expect(app.notice?.kind).toBe('error');
  expect(app.notice?.text).toMatch(/mislukt.*Probeer het opnieuw/);
});
