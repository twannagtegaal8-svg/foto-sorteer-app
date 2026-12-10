import { clusterFaces } from '../../src/people/faces';
import { buildPlanInputs } from '../../src/pipeline/analyze';
import { buildPlan } from '../../src/plan/plan';
import { moveMany, renameCategory } from '../../src/ui/edits';
import { makeBase, makeState, restore, rebind } from '../../src/session/snapshot';
import type { AnalysisResult, FaceGroup } from '../../src/pipeline/analyze';
import type { MediaItem, PersonRecord } from '../../src/types';

let seed = 1; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
const emb = (d: number) => Array.from({ length: d }, () => (rnd() - 0.5) * 0.6);
function world(n: number, persons: number): { result: AnalysisResult; people: PersonRecord[] } {
  const items: MediaItem[] = Array.from({ length: n }, (_, i) => ({ id: `m${i}`, kind: i % 9 === 0 ? 'video' : 'photo', name: `IMG_${i}.jpg`, file: new File([], `IMG_${i}.jpg`), takenAt: new Date(2019 + (i % 6), (i * 7) % 12, 1 + (i % 28)), gps: i % 5 === 0 ? { lat: 50 + (i % 20), lon: 4 + (i % 20) } : null }));
  const groups: FaceGroup[] = Array.from({ length: Math.min(persons * 2, n) }, (_, g) => ({ embedding: emb(128), itemIds: items.filter((_, i) => i % (persons * 2) === g).slice(0, 40).map((x) => x.id), known: null, thumb: 'data:image/jpeg;base64,' + 'A'.repeat(6000) }));
  const people: PersonRecord[] = groups.slice(0, persons).map((g, i) => ({ id: `p${i}`, embedding: g.embedding, relation: i % 3 ? 'vriend' : 'familie', name: `P${i}`, looks: Array.from({ length: 6 }, () => emb(128)) } as PersonRecord));
  const result: AnalysisResult = {
    items, trips: Array.from({ length: Math.max(1, n / 50) | 0 }, (_, t) => ({ id: `t${t}`, label: `Reis ${t}`, start: new Date(2020, 1, 1), end: new Date(2020, 1, 3), itemIds: items.slice(t * 20, t * 20 + 20).map((x) => x.id) })),
    contentLabels: new Map(items.map((x, i) => [x.id, i % 3 ? ['Strand', 'Eten', 'Hond', 'Stad', 'Auto'][i % 5] : null] as [string, string | null])),
    faceGroups: groups, warnings: { undecodable: 0, contentOff: false, facesOff: false, dateFromFile: 0 },
    embeddings: new Map(items.map((x) => [x.id, emb(512)] as [string, number[]])), screenshots: new Set(), home: null, homeKnown: false,
  };
  return { result, people };
}
/** Runs `fn` and fails when it takes longer than `budgetMs`. Budgets are about ten times what a slow laptop needs: they only catch work that grows with the square of the collection, not small slowdowns. */
const within = <T>(label: string, budgetMs: number, fn: () => T): T => {
  const s = performance.now(); const out = fn(); const ms = performance.now() - s;
  expect(ms, `${label} duurde ${ms.toFixed(0)} ms (budget ${budgetMs} ms)`).toBeLessThan(budgetMs);
  return out;
};

describe('schaal: 5.000 bestanden en 150 personen', () => {
  const { result, people } = world(5000, 150);
  test('plan, verplaatsen en hernoemen blijven snel', () => {
    const inputs = within('buildPlanInputs', 500, () => buildPlanInputs(result, people));
    let entries = within('buildPlan', 500, () => buildPlan(inputs));
    const moves = new Map(entries.slice(0, 500).map((e) => [e.itemId, 'Eigen map']));
    entries = within('moveMany (500 stuks)', 500, () => moveMany(entries, moves));
    within('moveMany (1 stuk op de volledige lijst)', 200, () => moveMany(entries, new Map([['m1', 'X']])));
    within('renameCategory', 200, () => renameCategory(entries, 'Strand', 'Zee'));
  });
  test('bewaren en herstellen van de sorteerstatus blijft snel', () => {
    const base = within('makeBase', 1000, () => makeBase(result, 'b', 1));
    const state = within('makeState', 300, () => makeState({ result, step: 'controleren', moves: new Map(), removed: new Set(), skipped: new Set(), screenshotChoice: null, continueFromId: null }, base, 1, 'A', 1));
    within('vingerafdruk van de status', 300, () => JSON.stringify(state));
    within('kopie van de basis (kost van één opslag)', 1500, () => structuredClone(base));
    const files = result.items.map((i) => i.file);
    const { found } = within('rebind', 500, () => rebind(base.items, files));
    within('restore', 3000, () => restore(base, state, found, people));
  }, 30000);
});

test('3.000 gezichten van 80 mensen worden in een paar seconden gegroepeerd', () => {
  const gauss = () => Math.sqrt(-2 * Math.log(rnd() + 1e-9)) * Math.cos(2 * Math.PI * rnd());
  const centre = Array.from({ length: 80 }, () => Array.from({ length: 128 }, () => gauss() * 0.75));
  const faces = Array.from({ length: 3000 }, () => centre[Math.floor(rnd() * 80)].map((v) => v + gauss() * 0.22));
  const groups = within('clusterFaces', 3000, () => clusterFaces(faces));
  expect(groups.length).toBeGreaterThan(20); // people are told apart, not lumped into a few groups
}, 30000);
