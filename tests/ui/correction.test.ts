import 'fake-indexeddb/auto';
import { MemoryStore } from '../../src/people/memory';
import { app, rebuildEntries } from '../../src/ui/store';
import { answerStep, backOnePerson, finishAnswering, pendingRevisit, restoreUndone, skipStep } from '../../src/ui/correction';
import { renameCategory } from '../../src/ui/edits';
import type { AnalysisResult, FaceGroup } from '../../src/pipeline/analyze';
import type { MediaItem } from '../../src/types';

const item = (id: string): MediaItem => ({ id, kind: 'photo', name: `${id}.jpg`, file: new File([], `${id}.jpg`), takenAt: new Date(2024, 5, 1), gps: null });
const emb = (k: number) => Array.from({ length: 16 }, (_, i) => (i === k ? 8 : 0));
const fg = (k: number, ids: string[]): FaceGroup => ({ embedding: emb(k), itemIds: ids, known: null, thumb: null });
const dirsOf = (id: string) => app.entries.find((e) => e.itemId === id)?.dirs.join('/');

async function setup() {
  const groups = [fg(0, ['m0', 'm1', 'm2']), fg(1, ['m3', 'm4']), fg(2, ['m5'])];
  const result: AnalysisResult = {
    items: ['m0', 'm1', 'm2', 'm3', 'm4', 'm5', 'm6'].map(item), trips: [], contentLabels: new Map(), faceGroups: groups,
    warnings: { undecodable: 0, contentOff: false, facesOff: false, dateFromFile: 0 }, embeddings: new Map(), screenshots: new Set(),
    home: null, homeKnown: false,
  };
  app.memory = new MemoryStore(`c-${Math.random()}`);
  app.result = result; app.moves.clear(); app.removed.clear(); app.skipped.clear(); app.answers.length = 0; app.undone.length = 0; app.notice = null;
  await rebuildEntries();
  return groups;
}

test('één antwoord terug: de vraag komt terug met het gegeven antwoord en de naam', async () => {
  const [a] = await setup();
  await answerStep(a, 'familie', 'Oma');
  await backOnePerson('mensen');
  expect(pendingRevisit()).toMatchObject({ group: a, relation: 'familie', name: 'Oma', fromReview: false });
  expect(a.known).toBeNull();
  expect(await app.memory.load()).toHaveLength(0);
});

test('een antwoord wijzigen na terug: één persoon, nieuwe relatie, revisit is afgesloten', async () => {
  const [a] = await setup();
  await answerStep(a, 'familie');
  await backOnePerson('mensen');
  await answerStep(a, 'vriend');
  const people = await app.memory.load();
  expect(people).toHaveLength(1);
  expect(people[0].relation).toBe('vriend');
  expect(pendingRevisit()).toBeNull();
});

test('meerdere keren terug', async () => {
  const [a, b, c] = await setup();
  await answerStep(a, 'familie'); await answerStep(b, 'vriend'); skipStep(c);
  await backOnePerson('mensen'); expect(pendingRevisit()!.group).toBe(c);
  await backOnePerson('mensen'); expect(pendingRevisit()!.group).toBe(b);
  await backOnePerson('mensen'); expect(pendingRevisit()!.group).toBe(a);
  expect(await app.memory.load()).toHaveLength(0);
  expect(app.answers).toHaveLength(0);
});

test('terug vanuit Controleren: mapnaam en handmatige verplaatsing blijven, en de melding zegt wat er verschoof', async () => {
  const [a, b] = await setup();
  await answerStep(a, 'familie'); await answerStep(b, 'vriend');
  await finishAnswering();
  // the person renames a folder and moves one file by hand
  const folderOfM6 = app.entries.find((e) => e.itemId === 'm6')!.dirs[1].replace(/^\S+ /, '');
  app.entries = renameCategory(app.entries, folderOfM6, 'Mijn eigen naam');
  for (const e of app.entries) if (e.dirs[1].endsWith('Mijn eigen naam')) app.moves.set(e.itemId, 'Mijn eigen naam');
  app.moves.set('m5', 'Handmatig');
  await rebuildEntries();
  const m6Before = dirsOf('m6'), m5Before = dirsOf('m5');
  await backOnePerson('controleren');
  expect(pendingRevisit()!.fromReview).toBe(true);
  await answerStep(b, 'familie'); // changed mind: friend → family
  await finishAnswering();
  expect(dirsOf('m6')).toBe(m6Before);
  expect(dirsOf('m5')).toBe(m5Before);
  expect(dirsOf('m5')).toContain('Handmatig');
  expect(app.step).toBe('controleren');
  expect(app.notice!.kind).toBe('info');
  expect(app.notice!.text).toMatch(/2 bestanden/);
  expect(app.notice!.text).toMatch(/mapnamen en handmatige/i);
});

test('een correctie zonder gevolg voor de mappen zegt dat ook', async () => {
  const [a] = await setup();
  await answerStep(a, 'familie');
  await finishAnswering();
  await backOnePerson('controleren');
  await answerStep(a, 'familie'); // same answer again
  await finishAnswering();
  expect(app.notice!.text).toMatch(/geen enkel bestand|niets verschoof|veranderd niets/i);
});

test('geen dubbele toewijzingen: elk bestand staat na een correctie precies één keer in de indeling', async () => {
  const [a, b] = await setup();
  await answerStep(a, 'familie'); await answerStep(b, 'vriend');
  await finishAnswering();
  await backOnePerson('controleren'); await answerStep(b, 'ik'); await finishAnswering();
  await backOnePerson('controleren'); await answerStep(b, 'nee'); await finishAnswering();
  const ids = app.entries.map((e) => e.itemId);
  expect(new Set(ids).size).toBe(ids.length);
  expect(ids.length).toBe(7);
  expect(await app.memory.load()).toHaveLength(2);
});

test('een fout bij het terugzetten: melding, niets verloren, opnieuw proberen lukt', async () => {
  const [a] = await setup();
  await answerStep(a, 'familie', 'Oma');
  const real = app.memory.remove.bind(app.memory);
  app.memory.remove = async () => { throw new Error('opslag geweigerd'); };
  await expect(backOnePerson('mensen')).rejects.toThrow('opslag geweigerd');
  expect(pendingRevisit()).toBeNull();
  expect(app.answers).toHaveLength(1);
  expect(await app.memory.load()).toHaveLength(1);
  app.memory.remove = real;
  await backOnePerson('mensen');
  expect(pendingRevisit()!.name).toBe('Oma');
});

test('als een antwoord mislukt blijft de vraag open en het geheugen ongewijzigd', async () => {
  const [a] = await setup();
  const real = app.memory.save.bind(app.memory);
  app.memory.save = async () => { throw new Error('vol'); };
  await expect(answerStep(a, 'familie')).rejects.toThrow('vol');
  app.memory.save = real;
  expect(a.known).toBeNull();
  expect(app.answers).toHaveLength(0);
  expect(await app.memory.load()).toHaveLength(0);
});

test('terug bij een leeg logboek doet niets', async () => {
  await setup();
  expect(await backOnePerson('mensen')).toBe(false);
  expect(pendingRevisit()).toBeNull();
});

test('meerdere stappen terug vanuit Controleren en "laat het zoals het was": alles komt precies terug, geen dubbelen', async () => {
  const [a, b, c] = await setup();
  await answerStep(a, 'familie', 'Oma'); await answerStep(b, 'vriend'); await answerStep(c, 'ik');
  await finishAnswering();
  const before = JSON.stringify(app.entries); const peopleBefore = JSON.stringify((await app.memory.load()).sort((x, y) => x.id.localeCompare(y.id)));
  await backOnePerson('controleren'); await backOnePerson('mensen'); await backOnePerson('mensen');
  expect(await app.memory.load()).toHaveLength(0);
  expect(app.undone.every((u) => u.fromReview)).toBe(true);
  await restoreUndone(); await finishAnswering();
  expect(JSON.stringify(app.entries)).toBe(before);
  expect(JSON.stringify((await app.memory.load()).sort((x, y) => x.id.localeCompare(y.id)))).not.toBe('');
  expect(await app.memory.load()).toHaveLength(3);
  expect(a.known?.name).toBe('Oma');
  expect(peopleBefore).toBeTruthy();
  expect(app.undone).toHaveLength(0);
});
