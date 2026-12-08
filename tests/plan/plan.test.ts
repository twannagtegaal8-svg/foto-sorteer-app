import { buildPlan } from '../../src/plan/plan';
import { LABELS } from '../../src/ai/labels';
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
  // “geen familie” decides nothing: the photo is sorted by subject exactly like a photo without a person
  expect(buildPlan([input({ relation: 'nee', contentLabel: 'Strand' })])[0].dirs[1])
    .toBe(buildPlan([input({ contentLabel: 'Strand' })])[0].dirs[1]);
});
test('foto van jezelf komt in de map Ik, tenzij er een reis of familie bij staat', () => {
  expect(buildPlan([input({ relation: 'ik', contentLabel: 'Strand' })])[0].dirs[1]).toBe("Foto's Ik");
  expect(buildPlan([input({ tripLabel: 'Vakantie Spanje', relation: 'ik' })])[0].dirs[1]).toBe("Foto's Vakantie Spanje");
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

const many = (label: string, count: number, extra: Parameters<typeof input>[0] = {}) =>
  Array.from({ length: count }, () => input({ contentLabel: label, ...extra }));

test('een enkel onderwerp gaat naar zijn brede groep, of naar Overig als ook die groep leeg blijft', () => {
  const es = buildPlan([...many('Honden', 6), ...many('Strand', 6), input({ contentLabel: 'Katten' })]);
  expect(new Set(es.map((e) => e.dirs[1]))).toEqual(new Set(["Foto's Honden", "Foto's Strand", "Foto's Overig"]));
  const two = buildPlan([...many('Honden', 6), ...many('Strand', 6), input({ contentLabel: 'Katten' }), input({ contentLabel: 'Vogels' })]);
  expect(new Set(two.map((e) => e.dirs[1]))).toEqual(new Set(["Foto's Honden", "Foto's Strand", "Foto's Dieren"]));
});
test('in een heel kleine bibliotheek is één foto genoeg voor de groep, maar niet voor een eigen map', () => {
  const es = buildPlan([...many('Honden', 3), input({ contentLabel: 'Katten' })]);
  expect(new Set(es.map((e) => e.dirs[1]))).toEqual(new Set(["Foto's Honden", "Foto's Dieren"]));
});
test('het aantal wordt per jaar en per soort bestand geteld', () => {
  const es = buildPlan([
    ...many('Honden', 12), input({ contentLabel: 'Katten' }),
    ...many('Honden', 12, { date: '2025-05-01T10:00:00' }), ...many('Katten', 2, { date: '2025-05-02T10:00:00' }),
  ]);
  expect(es.find((e) => e.dirs[0] === "Foto's 2026" && !e.dirs[1].includes('Honden'))!.dirs[1]).toBe("Foto's Overig");
  expect(es.filter((e) => e.dirs[0] === "Foto's 2025").map((e) => e.dirs[1])).toContain("Foto's Dieren");
});
test('reizen, familie en vrienden tellen niet mee en vallen niet terug', () => {
  const es = buildPlan([...many('Honden', 13), input({ relation: 'familie', contentLabel: 'Katten' }), input({ tripLabel: 'Vakantie Spanje', contentLabel: 'Katten' })]);
  expect(es.slice(13).map((e) => e.dirs[1])).toEqual(["Foto's Familie", "Foto's Vakantie Spanje"]);
});
test('onderwerpen met weinig foto’s worden in een grote bibliotheek samengevoegd', () => {
  const es = buildPlan([...many('Honden', 30), ...many('Katten', 3), ...many('Vogels', 3), ...many('Strand', 30)]);
  const folders = new Set(es.map((e) => e.dirs[1]));
  expect(folders).toEqual(new Set(["Foto's Honden", "Foto's Strand", "Foto's Dieren"]));
});
test('er komen nooit meer dan tien mappen per jaar, ook niet bij heel veel verschillende onderwerpen', () => {
  const firsts = [...new Map(LABELS.map((l) => [l.group, l.nl]))].slice(0, 14).map(([, nl]) => nl);
  expect(firsts.length).toBeGreaterThanOrEqual(12);
  const es = buildPlan(firsts.flatMap((l, k) => many(l, 5 + k)));
  const folders = new Set(es.map((e) => e.dirs[1]));
  expect(folders.size).toBeLessThanOrEqual(10);
  expect(es).toHaveLength(firsts.reduce((n, _, k) => n + 5 + k, 0)); // nobody got lost
});
test('mappen die de gebruiker zelf heeft gemaakt en screenshots worden nooit samengevoegd', () => {
  const es = buildPlan([...many('Honden', 30), input({ contentLabel: 'Voetbal Daan' }), input({ contentLabel: 'Schermafbeeldingen' })]);
  const folders = new Set(es.map((e) => e.dirs[1]));
  expect(folders).toContain("Foto's Voetbal Daan");
  expect(folders).toContain("Foto's Schermafbeeldingen");
});
test('mappen uit een eerdere sortering blijven bestaan, ook met weinig nieuwe foto’s', () => {
  const inputs = [...many('Honden', 30), ...many('Katten', 2)];
  const without = buildPlan(inputs);
  expect(new Set(without.map((e) => e.dirs[1]))).not.toContain("Foto's Katten");
  const known = new Set(["Foto's 2026/Foto's Katten"]);
  expect(new Set(buildPlan(inputs, { known }).map((e) => e.dirs[1]))).toContain("Foto's Katten");
});
test('foto’s met een persoon die als “geen familie” is gemarkeerd volgen dezelfde mapregels als foto’s zonder persoon', () => {
  const firsts = [...new Map(LABELS.map((l) => [l.group, l.nl]))].slice(0, 14).map(([, nl]) => nl);
  const folders = (relation: 'nee' | null) =>
    new Set(buildPlan(firsts.flatMap((l, k) => many(l, 5 + k).map((i) => ({ ...i, relation })))).map((e) => e.dirs[1]));
  expect(folders('nee')).toEqual(folders(null));
  expect(folders('nee').size).toBeLessThanOrEqual(10);
});
test('één foto met “geen familie” krijgt geen eigen map als het onderwerp te klein is', () => {
  const es = buildPlan([...many('Honden', 30), input({ relation: 'nee', contentLabel: 'Katten' })]);
  expect(es.at(-1)!.dirs[1]).not.toBe("Foto's Katten");
});
