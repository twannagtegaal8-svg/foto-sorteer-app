// @vitest-environment jsdom
import 'fake-indexeddb/auto';
import { vi } from 'vitest';
import { MemoryStore } from '../../src/people/memory';
import { SessionStore } from '../../src/session/db';
import { app, go, moveItems, rebuildEntries, removeItems, resetAll, touch } from '../../src/ui/store';
import { renameCategory } from '../../src/ui/edits';
import { answerStep, skipStep } from '../../src/ui/correction';
import { afterSave, beforeNewRun, claimHere, discardSaved, initSession, refreshSaved, resume, retrySave, saveNow, session } from '../../src/ui/session';
import type { AnalysisResult, FaceGroup } from '../../src/pipeline/analyze';
import type { MediaItem } from '../../src/types';

const mkFile = (i: number) => new File([new Uint8Array(10 + i)], `f${i}.jpg`, { lastModified: 5000 + i });
const emb = (k: number) => Array.from({ length: 16 }, (_, i) => (i === k ? 8 : 0));
const fg = (k: number, ids: string[]): FaceGroup => ({ embedding: emb(k), itemIds: ids, known: null, thumb: `data:t${k}` });
const ids = ['m0', 'm1', 'm2', 'm3', 'm4', 'm5', 'm6', 'm7'];
const dirsOf = (id: string) => app.entries.find((e) => e.itemId === id)?.dirs.join('/');

/** What the screen holds after a run: the files, the analysis result, no answers yet. */
function analysed(): { files: File[]; groups: FaceGroup[] } {
  const files = ids.map((_, i) => mkFile(i));
  const items: MediaItem[] = ids.map((id, i) => ({ id, kind: 'photo', name: files[i].name, file: files[i], takenAt: new Date(2024 + (i % 2), 5, i + 1), gps: null }));
  const groups = [fg(0, ['m0', 'm1', 'm2']), fg(1, ['m3', 'm4']), fg(2, ['m5'])];
  const result: AnalysisResult = {
    items, trips: [], contentLabels: new Map(), faceGroups: groups, warnings: { undecodable: 0, contentOff: false, facesOff: false, dateFromFile: 0 },
    embeddings: new Map(ids.map((id, i) => [id, [i, i + 1]])), screenshots: new Set(['m7']), home: null, homeKnown: false,
  };
  Object.assign(app, { memory: new MemoryStore(`s-${Math.random()}`), result, step: 'kiezen', answers: [], undone: [], correctionBase: null, skipped: new Set<FaceGroup>(), screenshotChoice: null, continueFrom: null });
  app.moves = new Map(); app.removed = new Set(); app.entries = []; app.notice = null;
  return { files, groups };
}
function newPage() {
  // A reload: everything in memory is gone, what is in IndexedDB stays.
  Object.assign(app, { result: null, step: 'kiezen', answers: [], undone: [], correctionBase: null, skipped: new Set(), screenshotChoice: null, continueFrom: null, entries: [], notice: null });
  app.moves = new Map(); app.removed = new Set();
  Object.assign(session, { base: null, baseResult: null, stored: null, seq: 0, lastJson: '', takeover: false, saved: null, status: { kind: 'none' } });
}
beforeEach(() => { session.store = new SessionStore(`ss-${Math.random()}`); Object.assign(session, { base: null, baseResult: null, stored: null, seq: 0, lastJson: '', takeover: false, saved: null, unreadable: null, status: { kind: 'none' } }); });

async function worked() {
  const { files, groups } = analysed();
  await rebuildEntries();
  go('mensen');
  await answerStep(groups[0], 'familie', 'Oma');
  skipStep(groups[2]);
  await answerStep(groups[1], 'vriend');
  go('controleren'); await rebuildEntries();
  // renamed folder + a file moved by hand + a removed file
  const folderOfM6 = app.entries.find((e) => e.itemId === 'm6')!.dirs[1].replace(/^\S+ /, '');
  app.entries = renameCategory(app.entries, folderOfM6, 'Mijn naam');
  for (const e of app.entries) if (e.dirs[1].endsWith('Mijn naam')) app.moves.set(e.itemId, 'Mijn naam');
  moveItems(['m6'], 'Handmatig');
  removeItems(['m7']);
  await rebuildEntries();
  return { files, groups };
}

test('na een analyse wordt de sortering bewaard, met status "bewaard"', async () => {
  const { groups } = analysed(); void groups;
  await rebuildEntries(); go('mensen');
  await saveNow();
  expect(session.status.kind).toBe('saved');
  expect((await session.store.read()).kind).toBe('ok');
});

test('herladen: dezelfde indeling, mapnamen, handmatige verplaatsingen, verwijderde bestanden en overgeslagen mensen komen terug', async () => {
  const { files } = await worked();
  await saveNow();
  const entriesBefore = JSON.stringify(app.entries);
  const memBefore = JSON.stringify((await app.memory.load()).map((p) => [p.id, p.relation, p.name]).sort());
  const movesBefore = JSON.stringify([...app.moves].sort()); const removedBefore = JSON.stringify([...app.removed]);
  newPage();
  await refreshSaved();
  expect(session.saved).toMatchObject({ step: 'controleren', count: 7 });
  const reloaded = files.map((f) => new File([new Uint8Array(f.size)], f.name, { lastModified: f.lastModified })); // new File objects, same files
  const r = await resume(reloaded);
  expect(r).toMatchObject({ ok: true, missing: 0, extra: 0 });
  expect(JSON.stringify(app.entries)).toBe(entriesBefore);
  expect(JSON.stringify([...app.moves].sort())).toBe(movesBefore);
  expect(JSON.stringify([...app.removed])).toBe(removedBefore);
  expect(JSON.stringify((await app.memory.load()).map((p) => [p.id, p.relation, p.name]).sort())).toBe(memBefore);
  expect(dirsOf('m6')).toContain('Handmatig');
  expect(app.step).toBe('controleren');
  expect(app.result!.items[0].file).toBe(reloaded[0]);
  expect(app.result!.faceGroups.filter((g) => !g.known)).toHaveLength(1); // only the skipped one is still unknown
  expect(app.skipped.size).toBe(1);
  expect(app.result!.faceGroups[0].known?.name).toBe('Oma');
});

test('vanaf het hervatten wordt weer verder bewaard, zonder een tweede kopie van de basis', async () => {
  const { files } = await worked(); await saveNow();
  newPage(); await refreshSaved();
  await resume(files);
  await saveNow();
  const before = await session.store.keysForTest();
  moveItems(['m0'], 'Nog een'); await saveNow();
  expect(await session.store.keysForTest()).toEqual(before);
  expect(session.status.kind).toBe('saved');
});

test('het opslaan van elke wijziging: een verplaatsing na de laatste opslag is na herladen er ook', async () => {
  const { files } = await worked(); await saveNow();
  moveItems(['m0'], 'Net verplaatst'); await saveNow();
  newPage(); await refreshSaved();
  await resume(files);
  expect(dirsOf('m0')).toContain('Net verplaatst');
});

test('andere foto’s gekozen: niet hervat, niets verandert aan het scherm of aan wat bewaard is', async () => {
  const { files } = await worked(); await saveNow();
  newPage(); await refreshSaved();
  const other = [mkFile(40), mkFile(41), files[0]];
  const r = await resume(other);
  expect(r).toMatchObject({ ok: false, reason: 'mismatch', matched: 1, total: 8 });
  expect(app.result).toBeNull();
  expect((await session.store.read()).kind).toBe('ok');
});

test('een paar bestanden ontbreken: hervatten lukt, het ontbrekende is overal weg en er komt een nieuwe, consistente basis', async () => {
  const { files } = await worked(); await saveNow();
  newPage(); await refreshSaved();
  const r = await resume(files.filter((f) => f.name !== 'f3.jpg'));
  expect(r).toMatchObject({ ok: true, missing: 1 });
  expect(app.result!.items.map((i) => i.id)).not.toContain('m3');
  expect(app.entries.map((e) => e.itemId)).not.toContain('m3');
  await saveNow();
  newPage(); await refreshSaved();
  const again = await resume(files.filter((f) => f.name !== 'f3.jpg'));
  expect(again).toMatchObject({ ok: true, missing: 0 });
  expect(app.skipped.size).toBe(1);
});

test('extra bestanden in de gekozen map worden gemeld, niet in de sortering gezet', async () => {
  const { files } = await worked(); await saveNow();
  newPage(); await refreshSaved();
  const r = await resume([...files, mkFile(90)]);
  expect(r).toMatchObject({ ok: true, extra: 1 });
  expect(app.result!.items).toHaveLength(8);
});

test('opslag vol: status "fout", de vorige bewaarde toestand blijft heel, en opnieuw proberen werkt', async () => {
  const { files } = await worked(); await saveNow();
  moveItems(['m0'], 'Te veel'); 
  session.store.failNextWriteForTest(new DOMException('vol', 'QuotaExceededError'));
  await saveNow();
  expect(session.status).toMatchObject({ kind: 'error' });
  expect((session.status as { message: string }).message).toMatch(/vol/);
  newPage(); await refreshSaved();
  await resume(files);
  expect(dirsOf('m0')).not.toContain('Te veel'); // still the last consistent state
  moveItems(['m0'], 'Nu wel'); session.store.failNextWriteForTest(new DOMException('vol', 'QuotaExceededError')); await saveNow();
  expect(session.status.kind).toBe('error');
  await retrySave();
  expect(session.status.kind).toBe('saved');
});

test('twee tabbladen: het tweede schrijft de bewaarde sortering niet kapot en weet dat het ergens anders open staat', async () => {
  const { files } = await worked(); await saveNow();
  // another tab claims the sorting
  await session.store.write({ state: { ...(await (async () => { const r = await session.store.read(); if (r.kind !== 'ok') throw new Error('x'); return r.state; })()), seq: 99, writer: 'ander' }, tab: 'ander-tab', expectBase: session.stored, takeover: true });
  moveItems(['m0'], 'Hier'); await saveNow();
  expect(session.status).toMatchObject({ kind: 'conflict', why: 'live' });
  const r = await session.store.read();
  expect(r.kind === 'ok' && r.state.moves.some(([, c]) => c === 'Hier')).toBe(false); // not overwritten
  // The person decides to continue here
  await claimHere();
  expect(session.status.kind).toBe('saved');
  void files;
});

test('een nieuw tabblad ziet dat de sortering elders open is (peek.live) en een weggevallen tabblad niet', async () => {
  await worked(); await saveNow();
  const other = new SessionStore(); void other;
  const peek = await session.store.peek('ander-tab');
  expect(peek!.live).toBe(true);
  expect((await session.store.peek(session.tab))!.live).toBe(false);
});

test('"Opnieuw beginnen" (resetAll) haalt de bewaarde sortering weg; een nieuwe pagina zonder sortering laat haar staan', async () => {
  initSession();
  await worked(); await saveNow();
  resetAll(); await vi.waitFor(async () => expect((await session.store.read()).kind).toBe('none'));
  // a page that only has something saved, but nothing open, does not delete it when something is "reset"
  await worked(); await saveNow(); newPage(); resetAll();
  await new Promise((r) => setTimeout(r, 30));
  expect((await session.store.read()).kind).toBe('ok');
});

test('na een succesvolle bewaring op schijf is er niets meer te hervatten en wordt niet meer bewaard', async () => {
  await worked(); await saveNow();
  await afterSave();
  expect((await session.store.read()).kind).toBe('none');
  expect(session.status.kind).toBe('none');
});

test('een nieuwe sortering starten terwijl er een bewaarde is: eerst vragen, bij nee blijft alles', async () => {
  await worked(); await saveNow(); newPage(); await refreshSaved();
  const no = vi.fn(async () => false);
  expect(await beforeNewRun(no)).toBe(false); expect(no).toHaveBeenCalledOnce();
  expect((await session.store.read()).kind).toBe('ok');
  expect(await beforeNewRun(async () => true)).toBe(true);
  // the new sorting replaces the saved one when it is first saved, not earlier
  expect((await session.store.read()).kind).toBe('ok');
  analysed(); await rebuildEntries(); go('mensen'); await saveNow();
  const r = await session.store.read();
  expect(r.kind === 'ok' && r.base.items).toHaveLength(8);
  expect(session.status.kind).toBe('saved');
});

test('veel wijzigingen vlak na elkaar worden één schrijfactie', async () => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] }); // the fake database needs real time for itself
  try {
    initSession();
    analysed(); await rebuildEntries(); go('mensen'); vi.advanceTimersByTime(500); await session.chain;
    const spy = vi.spyOn(session.store, 'write');
    moveItems(['m0'], 'A'); moveItems(['m1'], 'B'); touch(); moveItems(['m2'], 'C');
    expect(session.status.kind).toBe('pending');
    vi.advanceTimersByTime(600); await session.chain;
    expect(spy).toHaveBeenCalledTimes(1);
    expect(session.status.kind).toBe('saved');
  } finally { vi.useRealTimers(); }
});

test('een kapotte bewaarde sortering wordt niet gebruikt en niet stilletjes gewist', async () => {
  const { files } = await worked(); await saveNow();
  await session.store.corruptForTest('state:0'); await session.store.corruptForTest('state:1');
  newPage(); await refreshSaved();
  expect(session.saved).toBeNull(); expect(session.unreadable).not.toBeNull();
  expect(await resume(files)).toMatchObject({ ok: false, reason: 'unreadable' });
  expect(app.result).toBeNull();
  expect((await session.store.keysForTest()).length).toBeGreaterThan(0);
  await discardSaved();
  expect((await session.store.read()).kind).toBe('none');
});
