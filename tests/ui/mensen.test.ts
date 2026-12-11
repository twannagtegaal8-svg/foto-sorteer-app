// @vitest-environment jsdom
import 'fake-indexeddb/auto';
import { vi } from 'vitest';
import { MemoryStore } from '../../src/people/memory';
import { app, emit, rebuildEntries } from '../../src/ui/store';
import { stepMensen } from '../../src/ui/views/mensen';
import type { AnalysisResult, FaceGroup } from '../../src/pipeline/analyze';
import type { MediaItem } from '../../src/types';

URL.createObjectURL = vi.fn(() => 'blob:x'); URL.revokeObjectURL = vi.fn();
const item = (id: string): MediaItem => ({ id, kind: 'photo', name: `${id}.jpg`, file: new File([], `${id}.jpg`, { type: 'image/jpeg' }), takenAt: new Date(2024, 5, 1), gps: null });
const emb = (k: number) => Array.from({ length: 16 }, (_, i) => (i === k ? 8 : 0));
const fg = (k: number, ids: string[]): FaceGroup => ({ embedding: emb(k), itemIds: ids, known: null, thumb: null });

async function setup() {
  const groups = [fg(0, ['m0', 'm1', 'm2']), fg(1, ['m3', 'm4']), fg(2, ['m5'])];
  const result: AnalysisResult = {
    items: ['m0', 'm1', 'm2', 'm3', 'm4', 'm5'].map(item), trips: [], contentLabels: new Map(), faceGroups: groups,
    warnings: { undecodable: 0, contentOff: false, facesOff: false, dateFromFile: 0 }, embeddings: new Map(), screenshots: new Set(), home: null, homeKnown: false,
  };
  app.memory = new MemoryStore(`u-${Math.random()}`);
  app.result = result; app.moves.clear(); app.removed.clear(); app.skipped.clear(); app.answers.length = 0; app.undone.length = 0; app.correctionBase = null; app.notice = null; app.step = 'mensen';
  await rebuildEntries();
  return groups;
}
/** Render the current step and click a button by its text; returns the next render. */
async function click(el: HTMLElement, text: RegExp) {
  const b = [...el.querySelectorAll('button')].find((x) => text.test(x.textContent ?? ''));
  if (!b) throw new Error(`geen knop ${text}`);
  b.click();
  await vi.waitFor(() => expect(true).toBe(true));
  await new Promise((r) => setTimeout(r, 20));
  return stepMensen();
}
const buttons = (el: HTMLElement) => [...el.querySelectorAll('button')].map((b) => b.textContent!.trim());

test('bij de eerste vraag is er nog geen knop Vorige persoon', async () => {
  await setup();
  expect(buttons(await stepMensen())).not.toContain('Vorige persoon');
});

test('na een antwoord staat de knop er; terug laat dezelfde vraag zien met het antwoord gemarkeerd en de naam ingevuld', async () => {
  const [a] = await setup();
  let el = await stepMensen();
  el.querySelector<HTMLInputElement>('.who-name')!.value = 'Oma';
  el = await click(el, /^Ja, familie/);
  expect(a.known).not.toBeNull();
  expect(buttons(el)).toContain('Vorige persoon');
  el = await click(el, /Vorige persoon/);
  expect(a.known).toBeNull();
  expect(el.querySelector<HTMLInputElement>('.who-name')!.value).toBe('Oma');
  const chosen = el.querySelector('.choices .btn.chosen')!;
  expect(chosen.textContent).toMatch(/Ja, familie/);
  expect(chosen.getAttribute('aria-pressed')).toBe('true');
  expect(el.querySelector('.revisit')!.textContent).toMatch(/vorige antwoord/);
});

test('een ander antwoord geven na terug: één persoon, nieuwe relatie, volgende vraag komt', async () => {
  const [a, b] = await setup();
  let el = await stepMensen();
  el = await click(el, /^Ja, familie/);
  el = await click(el, /Vorige persoon/);
  el = await click(el, /Een vriend of vriendin/);
  const people = await app.memory.load();
  expect(people).toHaveLength(1);
  expect(people[0].relation).toBe('vriend');
  expect(a.known?.relation).toBe('vriend');
  expect(b.known).toBeNull();
  expect(el.querySelector('.revisit')).toBeNull();
});

test('meerdere keer terug gaat steeds één antwoord verder terug', async () => {
  const [a, b] = await setup();
  let el = await stepMensen();
  el = await click(el, /^Ja, familie/);
  el = await click(el, /Een vriend of vriendin/);
  el = await click(el, /Vorige persoon/);
  expect(b.known).toBeNull(); expect(a.known).not.toBeNull();
  el = await click(el, /Vorige persoon/);
  expect(a.known).toBeNull();
  expect(buttons(el)).not.toContain('Vorige persoon');
  expect(await app.memory.load()).toHaveLength(0);
});

test('een mislukte opslag toont een duidelijke melding en verandert niets', async () => {
  const [a] = await setup();
  const el = await stepMensen();
  app.memory.save = async () => { throw new Error('vol'); };
  const b = [...el.querySelectorAll('button')].find((x) => /^Ja, familie/.test(x.textContent!))!;
  b.click(); await new Promise((r) => setTimeout(r, 20));
  expect(el.querySelector('.who-problem')!.textContent).toMatch(/niets veranderd/);
  expect(a.known).toBeNull();
  expect(app.answers).toHaveLength(0);
});

test('vanuit Controleren: "Laat het zoals het was" zet hetzelfde antwoord terug en gaat naar de mappen', async () => {
  const [a] = await setup();
  let el = await stepMensen();
  el = await click(el, /^Ja, familie/);
  el.querySelectorAll('button'); // answered a; other questions remain
  const { backOnePerson, finishAnswering } = await import('../../src/ui/correction');
  await finishAnswering();
  expect(app.step).toBe('controleren');
  await backOnePerson('controleren');
  el = await stepMensen();
  expect(buttons(el)).not.toContain('Genoeg vragen, ga verder');
  el = await click(el, /Laat het zoals het was/);
  expect(a.known?.relation).toBe('familie');
  expect(app.step).toBe('controleren');
  expect(app.notice!.text).toMatch(/geen enkel bestand/);
  void emit;
});
