// @vitest-environment jsdom
import 'fake-indexeddb/auto';
import { vi } from 'vitest';

const confirmMock = vi.hoisted(() => vi.fn(async (_o?: unknown) => true));
vi.mock('../../src/ui/confirm', () => ({ askConfirm: confirmMock }));

import { MemoryStore } from '../../src/people/memory';
import { SessionStore } from '../../src/session/db';
import { app, go, rebuildEntries } from '../../src/ui/store';
import { refreshSaved, saveNow, session } from '../../src/ui/session';
import { resumeCard, resumeNotice, mismatchText } from '../../src/ui/views/hervatten';
import { saveStatus } from '../../src/ui/saveStatus';
import { startAnalysis } from '../../src/ui/views/kiezen';
import type { AnalysisResult } from '../../src/pipeline/analyze';
import type { MediaItem } from '../../src/types';

const mkFile = (i: number) => new File([new Uint8Array(10 + i)], `f${i}.jpg`, { lastModified: 5000 + i });
const files = [0, 1, 2, 3].map(mkFile);
const clean = () => {
  Object.assign(app, { result: null, step: 'kiezen', answers: [], undone: [], correctionBase: null, skipped: new Set(), continueFrom: null, entries: [], notice: null, memory: new MemoryStore(`h-${Math.random()}`) });
  app.moves = new Map(); app.removed = new Set();
  session.store = new SessionStore(`hh-${Math.random()}`);
  Object.assign(session, { base: null, baseResult: null, stored: null, seq: 0, lastJson: '', takeover: false, saved: null, unreadable: null, status: { kind: 'none' } });
};
async function saveOne() {
  const items: MediaItem[] = files.map((f, i) => ({ id: `m${i}`, kind: i === 3 ? 'video' : 'photo', name: f.name, file: f, takenAt: new Date(2024, 1, 1 + i), gps: null }));
  const result: AnalysisResult = { items, trips: [], contentLabels: new Map(), faceGroups: [], warnings: { undecodable: 0, contentOff: false, facesOff: false, dateFromFile: 0 }, embeddings: new Map(), screenshots: new Set(), home: null, homeKnown: false };
  app.result = result; await rebuildEntries(); go('controleren'); await saveNow();
  app.result = null; app.entries = []; app.step = 'kiezen'; // "reload"
  Object.assign(session, { base: null, baseResult: null, stored: null, seq: 0, lastJson: '', status: { kind: 'none' } });
  await refreshSaved();
}
const tick = () => new Promise((r) => setTimeout(r, 50));
const read = async (dir: FileSystemDirectoryHandle) => { void dir; return files; };
beforeEach(() => { clean(); confirmMock.mockClear(); confirmMock.mockResolvedValue(true); });

test('zonder bewaarde sortering is er geen kaart', () => { expect(resumeCard(read)).toBeNull(); });

test('met een bewaarde sortering: kaart met aantallen, stap en tijd, en een duidelijke uitleg dat foto’s niet bewaard worden', async () => {
  await saveOne();
  const card = resumeCard(read)!;
  expect(card.textContent).toMatch(/Ga verder waar je was/);
  expect(card.textContent).toMatch(/3 foto’s en 1 video/);
  expect(card.textContent).toMatch(/stap Controleren/);
  expect(card.textContent).toMatch(/nergens bewaard/);
  expect([...card.querySelectorAll('button')].map((b) => b.textContent)).toEqual(expect.arrayContaining(['Kies dezelfde foto’s', 'Bewaarde sortering verwijderen']));
});

test('dezelfde foto’s kiezen hervat: scherm, melding en indeling zijn terug', async () => {
  await saveOne();
  const card = resumeCard(read)!;
  const input = card.querySelector<HTMLInputElement>('input[type=file]')!;
  Object.defineProperty(input, 'files', { value: files, configurable: true });
  input.dispatchEvent(new Event('change'));
  await vi.waitFor(() => expect(app.result).not.toBeNull());
  expect(app.step).toBe('controleren');
  expect(app.entries).toHaveLength(4);
  expect(app.notice!.text).toMatch(/hervat bij de stap Controleren/);
});

test('andere foto’s: duidelijke melding, knoppen weer bruikbaar, niets veranderd', async () => {
  await saveOne();
  const card = resumeCard(read)!;
  const input = card.querySelector<HTMLInputElement>('input[type=file]')!;
  Object.defineProperty(input, 'files', { value: [mkFile(50), mkFile(51)], configurable: true });
  input.dispatchEvent(new Event('change'));
  await vi.waitFor(() => expect(card.querySelector('.resume-problem')!.textContent).not.toBe(''));
  expect(card.querySelector('.resume-problem')!.textContent).toBe(mismatchText(0, 4));
  expect(app.result).toBeNull();
  expect([...card.querySelectorAll('button')].every((b) => !b.disabled)).toBe(true);
  expect((await session.store.read()).kind).toBe('ok');
});

test('open in een ander tabblad wordt gezegd', async () => {
  await saveOne();
  const r = await session.store.read(); if (r.kind !== 'ok') throw new Error();
  await session.store.write({ state: { ...r.state, seq: r.state.seq + 1 }, tab: 'ander', expectBase: r.base.id, takeover: true });
  await refreshSaved();
  expect(resumeCard(read)!.textContent).toMatch(/open in een ander tabblad/);
});

test('verwijderen vraagt eerst; bij annuleren blijft alles, bij ja is het weg', async () => {
  await saveOne();
  const del = () => [...resumeCard(read)!.querySelectorAll('button')].find((b) => /verwijderen/.test(b.textContent!))!;
  confirmMock.mockResolvedValueOnce(false);
  del().click(); await tick();
  expect((await session.store.read()).kind).toBe('ok');
  del().click(); await tick();
  expect((await session.store.read()).kind).toBe('none');
  expect(confirmMock).toHaveBeenCalledTimes(2);
  expect(JSON.stringify(confirmMock.mock.calls[0][0])).toMatch(/leerde|geleerd/);
});

test('een beschadigde bewaarde sortering wordt als zodanig getoond, niet verborgen', async () => {
  await saveOne();
  await session.store.corruptForTest('state:0'); await session.store.corruptForTest('state:1');
  await refreshSaved();
  const card = resumeCard(read)!;
  expect(card.textContent).toMatch(/beschadigd/);
});

test('een nieuwe analyse starten terwijl er een bewaarde sortering is vraagt eerst, en bij nee gebeurt er niets', async () => {
  await saveOne();
  confirmMock.mockResolvedValueOnce(false);
  await startAnalysis([mkFile(70)]);
  expect(confirmMock).toHaveBeenCalledOnce();
  expect(app.step).toBe('kiezen'); expect(app.ctrl).toBeNull();
  expect((await session.store.read()).kind).toBe('ok');
  const text = (confirmMock.mock.calls[0][0] as { text: string }).text;
  expect(text).toMatch(/vervangt/); expect(text).toMatch(/Kies dezelfde foto/);
});

test('de opslagstatus volgt wat er echt gebeurt: bewaard, fout met knop, ander tabblad met knop, en weer bewaard', async () => {
  const items: MediaItem[] = files.map((f, k) => ({ id: `m${k}`, kind: 'photo', name: f.name, file: f, takenAt: new Date(2024, 1, 1 + k), gps: null }));
  app.result = { items, trips: [], contentLabels: new Map(), faceGroups: [], warnings: { undecodable: 0, contentOff: false, facesOff: false, dateFromFile: 0 }, embeddings: new Map(), screenshots: new Set(), home: null, homeKnown: false };
  await rebuildEntries(); app.step = 'controleren';
  const el = saveStatus();
  expect(el.hidden).toBe(true);
  await saveNow();
  expect(el.hidden).toBe(false);
  expect(el.textContent).toMatch(/Bewaard op dit apparaat om \d\d:\d\d/);
  expect(el.textContent).toMatch(/opnieuw te kiezen/);
  // storage full
  session.store.failNextWriteForTest(new DOMException('vol', 'QuotaExceededError'));
  app.moves.set('m0', 'X'); await saveNow();
  expect(el.getAttribute('role')).toBe('alert');
  expect(el.textContent).toMatch(/opslag van je browser is vol/);
  expect(el.textContent).toMatch(/raak je je werk kwijt/);
  el.querySelector('button')!.click();
  await vi.waitFor(() => expect(el.textContent).toMatch(/Bewaard op dit apparaat/));
  // another tab takes over
  const r = await session.store.read(); if (r.kind !== 'ok') throw new Error();
  await session.store.write({ state: { ...r.state, seq: r.state.seq + 1 }, tab: 'ander', expectBase: r.base.id, takeover: true });
  app.moves.set('m1', 'Y'); await saveNow();
  expect(el.textContent).toMatch(/ook open in een ander tabblad/);
  el.querySelector('button')!.click();
  await vi.waitFor(() => expect(el.textContent).toMatch(/Bewaard op dit apparaat/));
  app.result = null;
});
