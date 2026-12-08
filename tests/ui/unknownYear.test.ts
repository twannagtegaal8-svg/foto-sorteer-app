import 'fake-indexeddb/auto';
import { MemoryStore } from '../../src/people/memory';
import { app, rebuildEntries, useUnknownYear } from '../../src/ui/store';
import type { AnalysisResult } from '../../src/pipeline/analyze';
import type { MediaItem } from '../../src/types';

const item = (id: string, year: number): MediaItem => ({ id, kind: 'photo', name: `${id}.jpg`, file: new File([], `${id}.jpg`), takenAt: new Date(year, 5, 1), gps: null });
const dirsOf = (id: string) => app.entries.find((e) => e.itemId === id)!.dirs.join('/');

async function setup() {
  const result: AnalysisResult = {
    items: [item('m0', 2024), item('m1', 2021)], trips: [], contentLabels: new Map([['m0', null], ['m1', null]]), faceGroups: [],
    warnings: { undecodable: 0, contentOff: false, facesOff: false, dateFromFile: 1 }, embeddings: new Map(), screenshots: new Set(),
    home: null, homeKnown: false, guessedDates: new Set(['m0']),
  };
  app.memory = new MemoryStore(`t-${Math.random()}`);
  app.result = result; app.moves.clear(); app.removed.clear();
  await rebuildEntries();
  return result;
}

test('voor de knop staat een bestand zonder opnamedatum in het jaar van de bestandsdatum', async () => {
  await setup();
  expect(dirsOf('m0')).toContain('2024');
});
test('"Zet ze in Onbekend jaar" verplaatst alleen de bestanden zonder opnamedatum', async () => {
  const r = await setup();
  await useUnknownYear();
  expect(dirsOf('m0')).toContain('Onbekend jaar');
  expect(dirsOf('m1')).toContain('2021');
  expect(r.guessedDates!.size).toBe(0);
  expect(r.warnings.dateFromFile).toBe(0);
});
test('zonder zo’n bestanden doet de knop niets', async () => {
  const r = await setup();
  r.guessedDates!.clear();
  await useUnknownYear();
  expect(dirsOf('m0')).toContain('2024');
});
