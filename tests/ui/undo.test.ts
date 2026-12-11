// @vitest-environment jsdom
import 'fake-indexeddb/auto';
import type { PlanEntry } from '../../src/types';

const { app, moveItems, moveWithUndo, resetAll } = await import('../../src/ui/store');
const entry = (id: string, folder: string): PlanEntry => ({ itemId: id, dirs: ["Foto's 2025", `Foto's ${folder}`], fileName: `${id}.jpg` });

beforeEach(() => resetAll());

test('ongedaan maken haalt terug wat nog in de map staat, volgt een ander jaar en laat eigen keuzes staan', () => {
  app.entries = [entry('a', 'Hond'), entry('b', 'Hond')];
  const undo = moveWithUndo(['a', 'b'], 'Favorieten');
  moveItems(['b'], 'Strand'); // moved on by hand afterwards
  app.entries = app.entries.map((e) => ({ ...e, dirs: ["Foto's Onbekend jaar", e.dirs[1]] as [string, string] })); // "Zet ze in Onbekend jaar"
  undo();
  expect(app.entries.map((e) => e.dirs.join('/'))).toEqual(["Foto's Onbekend jaar/Foto's Hond", "Foto's Onbekend jaar/Foto's Strand"]);
  expect(app.moves.has('a')).toBe(false);
  expect(app.moves.get('b')).toBe('Strand');
});

test('wie al met de hand verplaatst was, is dat na ongedaan maken weer', () => {
  app.entries = [entry('a', 'Hond')];
  moveItems(['a'], 'Strand');
  moveWithUndo(['a'], 'Favorieten')();
  expect(app.entries[0].dirs[1]).toBe("Foto's Strand");
  expect(app.moves.get('a')).toBe('Strand');
});
