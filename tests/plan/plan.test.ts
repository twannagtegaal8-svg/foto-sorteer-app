import { buildPlan } from '../../src/plan/plan';
import type { MediaItem, PlanInput } from '../../src/types';

let n = 0;
const input = (o: Partial<PlanInput> & { kind?: 'photo' | 'video'; date?: string | null; name?: string }): PlanInput => ({
  item: {
    id: `i${n++}`, kind: o.kind ?? 'photo', name: o.name ?? `f${n}.jpg`, file: new File([], 'x'),
    takenAt: o.date === null ? null : new Date(o.date ?? '2026-07-10T10:00:00'), gps: null,
  } as MediaItem,
  tripLabel: o.tripLabel ?? null, relation: o.relation ?? null, contentLabel: o.contentLabel ?? null,
});

test('foto uit Spanje 2026', () => {
  const [e] = buildPlan([input({ tripLabel: 'Vakantie Spanje' })]);
  expect(e.dirs).toEqual(["Foto's 2026", "Foto's Vakantie Spanje"]);
});
test('video van familie zonder reis', () => {
  const [e] = buildPlan([input({ kind: 'video', date: '2025-03-01T10:00:00', relation: 'familie' })]);
  expect(e.dirs).toEqual(["Video's 2025", "Video's Familie"]);
});
test('reis wint van familie, familie van vrienden, vrienden van inhoud', () => {
  expect(buildPlan([input({ tripLabel: 'Vakantie Spanje', relation: 'familie' })])[0].dirs[1]).toBe("Foto's Vakantie Spanje");
  expect(buildPlan([input({ relation: 'familie', contentLabel: 'Strand' })])[0].dirs[1]).toBe("Foto's Familie");
  expect(buildPlan([input({ relation: 'vriend', contentLabel: 'Strand' })])[0].dirs[1]).toBe("Foto's Vrienden");
  expect(buildPlan([input({ relation: 'nee', contentLabel: 'Strand' })])[0].dirs[1]).toBe("Foto's Strand");
});
test('zonder datum en zonder categorie', () => {
  const [e] = buildPlan([input({ date: null })]);
  expect(e.dirs).toEqual(["Foto's Onbekend jaar", "Foto's Overig"]);
});
test('twee bestanden met dezelfde naam in dezelfde map', () => {
  const es = buildPlan([input({ name: 'IMG_1.jpg' }), input({ name: 'IMG_1.jpg' })]);
  expect(es.map((e) => e.fileName)).toEqual(['IMG_1.jpg', 'IMG_1 (2).jpg']);
});
test('zelfde naam in verschillende mappen blijft gelijk', () => {
  const es = buildPlan([input({ name: 'a.jpg' }), input({ name: 'a.jpg', date: '2025-01-01T10:00:00' })]);
  expect(es.map((e) => e.fileName)).toEqual(['a.jpg', 'a.jpg']);
});
test('reis over nieuwjaar: elk bestand in het jaar van zijn eigen datum, zelfde reislabel', () => {
  const es = buildPlan([
    input({ date: '2025-12-31T10:00:00', tripLabel: 'Vakantie Spanje' }),
    input({ date: '2026-01-02T10:00:00', tripLabel: 'Vakantie Spanje' }),
  ]);
  expect(es.map((e) => e.dirs)).toEqual([
    ["Foto's 2025", "Foto's Vakantie Spanje"], ["Foto's 2026", "Foto's Vakantie Spanje"],
  ]);
});
test('verboden tekens in reislabel worden opgeschoond', () => {
  const [e] = buildPlan([input({ tripLabel: 'Vakantie: Spanje/Portugal?' })]);
  expect(e.dirs[1]).toBe("Foto's Vakantie SpanjePortugal");
});
test('bestandsnaam met verboden tekens wordt opgeschoond', () => {
  const [e] = buildPlan([input({ name: 'a:b?.jpg' })]);
  expect(e.fileName).toBe('ab.jpg');
});
test('lange bestandsnaam behoudt zijn extensie', () => {
  const [e] = buildPlan([input({ name: 'a'.repeat(200) + '.jpg' })]);
  expect(e.fileName.endsWith('.jpg')).toBe(true);
  expect(e.fileName.length).toBeLessThanOrEqual(90);
});
