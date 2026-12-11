import { makeBase, makeState, rebind, restore, fileKey } from '../../src/session/snapshot';
import type { AnalysisResult, FaceGroup } from '../../src/pipeline/analyze';
import type { MediaItem, PersonRecord } from '../../src/types';

const file = (name: string, size = 10, modified = 1000) => new File([new Uint8Array(size)], name, { lastModified: modified });
const item = (i: number, taken: Date | null = new Date(2024, 5, i + 1)): MediaItem => ({ id: `m${i}`, kind: i === 5 ? 'video' : 'photo', name: `f${i}.jpg`, file: file(`f${i}.jpg`, 10 + i, 1000 + i), takenAt: taken, gps: i === 1 ? { lat: 52, lon: 5 } : null });
const emb = (k: number) => Array.from({ length: 16 }, (_, i) => (i === k ? 8 : 0));
const world = () => {
  const groups: FaceGroup[] = [{ embedding: emb(0), itemIds: ['m0', 'm1'], known: null, thumb: 'data:a', size: 3 }, { embedding: emb(1), itemIds: ['m2'], known: null, thumb: null }, { embedding: emb(2), itemIds: ['m3', 'm4'], known: null, thumb: 'data:c' }];
  const result: AnalysisResult = {
    items: [0, 1, 2, 3, 4, 5].map((i) => item(i)),
    trips: [{ id: 't1', label: 'Spanje', start: new Date(2024, 5, 1), end: new Date(2024, 5, 3), itemIds: ['m0', 'm1', 'm2'] }],
    contentLabels: new Map([['m0', 'Strand'], ['m3', null]]), faceGroups: groups,
    warnings: { undecodable: 1, contentOff: false, facesOff: false, dateFromFile: 2 },
    embeddings: new Map([['m0', [0.5, 0.25]], ['m3', [1, 2]]]), screenshots: new Set(['m4']), home: { lat: 52, lon: 5 }, homeKnown: true, guessedDates: new Set(['m2']),
  };
  return result;
};
const filesOf = (r: AnalysisResult) => r.items.map((i) => i.file);

test('bestanden worden herkend aan naam, grootte en datum', () => {
  expect(fileKey(file('a.jpg', 3, 77))).toBe('a.jpg|3|77');
});

test('basis en toestand terug: alles komt gelijk terug (datums, gps, trips, labels, groepen, vingerafdrukken)', () => {
  const r = world();
  const base = makeBase(r, 'b1', 5);
  const state = makeState({ result: r, step: 'controleren', moves: new Map([['m0', 'Eigen']]), removed: new Set(['m5']), skipped: new Set([r.faceGroups[1]]), screenshotChoice: 'keep', continueFromId: 'h9' }, base, 3, 'A', 6);
  const { found, missing, extra } = rebind(base.items, filesOf(r));
  expect(missing).toEqual([]); expect(extra).toEqual([]);
  const back = restore(base, state, found, []);
  expect(back.result.items.map((i) => [i.id, i.name, i.kind, i.takenAt?.getTime() ?? null, i.gps])).toEqual(r.items.map((i) => [i.id, i.name, i.kind, i.takenAt?.getTime() ?? null, i.gps]));
  expect(back.result.items[0].file).toBe(r.items[0].file);
  expect(back.result.trips).toEqual(r.trips);
  expect([...back.result.contentLabels]).toEqual([...r.contentLabels]);
  expect(back.result.faceGroups.map((g) => [g.itemIds, g.thumb, g.size, g.known])).toEqual(r.faceGroups.map((g) => [g.itemIds, g.thumb, g.size, g.known]));
  expect(back.result.faceGroups[0].embedding).toEqual(emb(0));
  expect(back.result.embeddings.get('m0')).toEqual([0.5, 0.25]);
  expect([...back.result.screenshots]).toEqual(['m4']);
  expect(back.result.home).toEqual({ lat: 52, lon: 5 }); expect(back.result.homeKnown).toBe(true);
  expect(back.result.warnings).toEqual(r.warnings);
  expect([...back.moves]).toEqual([['m0', 'Eigen']]); expect([...back.removed]).toEqual(['m5']);
  expect(back.skipped.has(back.result.faceGroups[1])).toBe(true); expect(back.skipped.size).toBe(1);
  expect(back.screenshotChoice).toBe('keep'); expect(back.continueFromId).toBe('h9'); expect(back.step).toBe('controleren');
});

test('wie al een antwoord heeft in het geheugen, is na herstel weer "bekend"', () => {
  const r = world(); const base = makeBase(r, 'b1', 5);
  const state = makeState({ result: r, step: 'mensen', moves: new Map(), removed: new Set(), skipped: new Set(), screenshotChoice: null, continueFromId: null }, base, 1, 'A', 6);
  const oma: PersonRecord = { id: 'p1', embedding: emb(0), relation: 'familie', name: 'Oma' };
  const back = restore(base, state, rebind(base.items, filesOf(r)).found, [oma]);
  expect(back.result.faceGroups[0].known?.id).toBe('p1');
  expect(back.result.faceGroups[1].known).toBeNull();
});

test('"Onbekend jaar" blijft: bestanden zonder datum krijgen hem niet terug', () => {
  const r = world(); const base = makeBase(r, 'b1', 5);
  r.items[2].takenAt = null; r.guessedDates!.clear();
  const state = makeState({ result: r, step: 'controleren', moves: new Map(), removed: new Set(), skipped: new Set(), screenshotChoice: null, continueFromId: null }, base, 2, 'A', 6);
  expect(state.nulled).toEqual(['m2']);
  const back = restore(base, state, rebind(base.items, filesOf(r)).found, []);
  expect(back.result.items[2].takenAt).toBeNull();
  expect(back.result.guessedDates!.size).toBe(0);
});

test('ontbrekende bestanden verdwijnen overal, en verwijzingen schuiven netjes mee', () => {
  const r = world(); const base = makeBase(r, 'b1', 5);
  const state = makeState({ result: r, step: 'controleren', moves: new Map([['m2', 'X'], ['m0', 'Y']]), removed: new Set(['m2', 'm5']), skipped: new Set([r.faceGroups[1], r.faceGroups[2]]), screenshotChoice: null, continueFromId: null }, base, 2, 'A', 6);
  const files = filesOf(r).filter((f) => f.name !== 'f2.jpg'); // m2 is gone
  const { found, missing } = rebind(base.items, files);
  expect(missing.map((m) => m.id)).toEqual(['m2']);
  const back = restore(base, state, found, []);
  expect(back.result.items.map((i) => i.id)).toEqual(['m0', 'm1', 'm3', 'm4', 'm5']);
  expect(back.result.faceGroups).toHaveLength(2); // the group with only m2 is gone
  expect(back.result.trips[0].itemIds).toEqual(['m0', 'm1']);
  expect([...back.moves]).toEqual([['m0', 'Y']]); expect([...back.removed]).toEqual(['m5']);
  expect(back.skipped.size).toBe(1); expect(back.skipped.has(back.result.faceGroups[1])).toBe(true); // the old group 2
  expect(back.result.guessedDates!.size).toBe(0);
});

test('extra bestanden in de gekozen map worden gemeld en niet meegenomen; dubbele bestanden worden één voor één gekoppeld', () => {
  const r = world(); r.items.push({ ...item(9), id: 'm9', name: 'f0.jpg', file: file('f0.jpg', 10, 1000) }); r.items[0].file = file('f0.jpg', 10, 1000); // same key twice
  const base = makeBase(r, 'b1', 5);
  const chosen = [...filesOf(r), file('nieuw.jpg', 5, 5)];
  const { found, extra, missing } = rebind(base.items, chosen);
  expect(missing).toEqual([]); expect(extra.map((f) => f.name)).toEqual(['nieuw.jpg']);
  expect(found.get('m0')).not.toBe(found.get('m9'));
});
