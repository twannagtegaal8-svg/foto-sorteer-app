import { createClipLabeler, matchLearned } from '../ai/content';
import { bareCategory, moveMany } from './edits';
import { sanitizeName } from '../plan/names';
import { createFaceDetector } from '../ai/faceModel';
import { MemoryStore } from '../people/memory';
import { buildPlanInputs, type AnalysisResult, type FaceGroup } from '../pipeline/analyze';
import { HistoryStore, folderNames, knownDirs, type Sorting } from '../history/history';
import { buildPlan } from '../plan/plan';
import { detectTrips } from '../trips/trips';
import type { Home, PlanEntry } from '../types';
import type { Revisiting, Step as AnswerStep } from '../people/answerLog';
import { clearThumbs } from './thumbs';

export type Step = 'kiezen' | 'bezig' | 'mensen' | 'controleren' | 'opslaan';
export const STEPS: { id: Step; label: string }[] = [
  { id: 'kiezen', label: 'Kiezen' }, { id: 'bezig', label: 'Bekijken' }, { id: 'mensen', label: 'Mensen' },
  { id: 'controleren', label: 'Controleren' }, { id: 'opslaan', label: 'Opslaan' },
];
export interface Notice { kind: 'info' | 'warn' | 'error'; text: string }

export const app = {
  memory: new MemoryStore(),
  history: new HistoryStore(),
  /** An earlier sorting the new photos are added to: its folders keep receiving photos, and it is updated when they are saved. */
  continueFrom: null as Sorting | null,
  labeler: createClipLabeler(),
  faces: createFaceDetector(),
  step: 'kiezen' as Step,
  result: null as AnalysisResult | null,
  /** The files being looked at right now; the loading screen shows some of them falling into the folder. */
  files: [] as File[],
  entries: [] as PlanEntry[],
  /** Folders the person chose by hand (item id -> folder name). They survive a rebuild of the folders. */
  moves: new Map<string, string>(),
  /** Files the person removed from the sorting: they are not copied to the new folders. Originals are never touched. */
  removed: new Set<string>(),
  /** What the person answered when Mapjesmaker offered to remove the screenshots. */
  screenshotChoice: null as 'remove' | 'keep' | null,
  onScreenshots: null as ((count: number) => void) | null,
  skipped: new Set<FaceGroup>(),
  /** The answers given in the "Wie is dit?" step, newest last, each with what it takes to take it back (see people/answerLog). */
  answers: [] as AnswerStep[],
  /** Answers taken back with "Vorige persoon" and not given again yet, the last one taken back is asked first. They give the previous answer back as a suggestion. */
  undone: [] as Revisiting[],
  /** The folders as they were when the person went back from the review, to tell afterwards what a correction moved. */
  correctionBase: null as PlanEntry[] | null,
  notice: null as Notice | null,
  /** The last thing that went wrong, for the diagnose report. */
  lastError: null as { name: string; message: string } | null,
  ctrl: null as AbortController | null,
  onProgress: null as ((done: number, total: number) => void) | null,
  onStage: null as ((stage: 'gezichten') => void) | null,
};

const listeners = new Set<() => void>();
export const onChange = (fn: () => void) => { listeners.add(fn); };
/** Something the person changed that is worth saving, whether or not a screen needs to redraw for it. */
const touched = new Set<() => void>();
export const onTouch = (fn: () => void) => { touched.add(fn); };
export const touch = () => touched.forEach((fn) => fn());
export const emit = () => { listeners.forEach((fn) => fn()); touch(); };
export const go = (step: Step, notice: Notice | null = null) => { app.step = step; app.notice = notice; emit(); };
export const fileMap = () => new Map((app.result?.items ?? []).map((i) => [i.id, i.file]));

/** Recompute folders from the analysis and the current people answers. Folders chosen or renamed by hand (`app.moves`) and removed files stay as they are. */
export async function rebuildEntries() {
  if (!app.result) return;
  const { result } = app;
  // Folders learned since the analysis (also in earlier batches' memory) apply to the fingerprints we already have.
  const learned = (await app.memory.loadCategories()).filter((c) => c.examples.length);
  for (const [id, e] of result.embeddings) {
    const hit = matchLearned(e, learned);
    if (hit) result.contentLabels.set(id, hit);
  }
  const inputs = buildPlanInputs(result, await app.memory.load()).filter((i) => !app.removed.has(i.item.id));
  app.entries = moveMany(buildPlan(inputs, { known: app.continueFrom ? knownDirs(app.continueFrom) : undefined }), app.moves);
  touch();
}

/** Folder names of the earlier sorting being added to, so they can be picked when moving photos. */
export const earlierFolderNames = () => (app.continueFrom ? folderNames(app.continueFrom) : []);

/** Start a new batch that is added to an earlier sorting. */
export function continueSorting(sorting: Sorting) {
  resetAll();
  app.continueFrom = sorting;
  emit();
}

/** Take files out of the sorting (they are not copied later). Returns what was removed so it can be undone. */
/** Files that only have the date they were last changed go to "Onbekend jaar" instead of a year that may just be the copy date. */
export async function useUnknownYear() {
  const { result } = app;
  if (!result?.guessedDates?.size) return;
  for (const item of result.items) if (result.guessedDates.has(item.id)) item.takenAt = null;
  result.guessedDates.clear();
  result.warnings = { ...result.warnings, dateFromFile: 0 };
  await rebuildEntries();
  emit();
}
export function removeItems(ids: string[]): string[] {
  const gone = ids.filter((id) => !app.removed.has(id));
  for (const id of gone) { app.removed.add(id); app.moves.delete(id); }
  app.entries = app.entries.filter((e) => !app.removed.has(e.itemId));
  touch();
  return gone;
}
export async function restoreItems(ids: string[]) {
  for (const id of ids) app.removed.delete(id);
  await rebuildEntries();
}
/** Screenshots that are still part of the sorting. */
export const liveScreenshots = () => [...(app.result?.screenshots ?? [])].filter((id) => !app.removed.has(id));

/** Put photos in a folder by hand, and remember that choice. */
export function moveItems(ids: string[], category: string) {
  const moves = new Map(ids.map((id) => [id, category] as const));
  for (const [id, c] of moves) app.moves.set(id, c);
  app.entries = moveMany(app.entries, moves);
  touch();
}

/** Like moveItems, and returns how to take that back. Photos put somewhere else since then stay where they were put. */
export function moveWithUndo(ids: string[], category: string): () => void {
  const wanted = new Set(ids);
  const before = new Map(app.entries.filter((e) => wanted.has(e.itemId)).map((e) => [e.itemId, { folder: bareCategory(e.dirs[1]), move: app.moves.get(e.itemId) }]));
  moveItems(ids, category);
  return () => {
    const mine = app.entries.filter((e) => before.has(e.itemId) && bareCategory(e.dirs[1]) === sanitizeName(category));
    for (const e of mine) {
      const { move } = before.get(e.itemId)!;
      if (move === undefined) app.moves.delete(e.itemId); else app.moves.set(e.itemId, move);
    }
    // Only the folder goes back: the year may have changed meanwhile ("Onbekend jaar").
    app.entries = moveMany(app.entries, new Map(mine.map((e) => [e.itemId, before.get(e.itemId)!.folder])));
  };
}

const discardHooks = new Set<() => void>();
/** Views with their own remembered state (selection, open folder) register here so they forget it with the results. */
export const onDiscard = (fn: () => void) => { discardHooks.add(fn); };
/** Forget everything about the current batch of files: previews, selections, open folder. */
export function discardBatch() { app.answers.length = 0; app.undone.length = 0; app.correctionBase = null; app.moves.clear(); app.removed.clear(); app.screenshotChoice = null; app.onScreenshots = null; clearThumbs(); discardHooks.forEach((fn) => fn()); }

/**
 * Start looking at files. A run that is still going is stopped first. `current()` tells whether this run is still the one the
 * screen waits for: after a reset it is not, and the old run must then leave the screen and `app` alone.
 */
export function beginRun() {
  app.ctrl?.abort();
  const ctrl = new AbortController();
  app.ctrl = ctrl;
  return { ctrl, current: () => app.ctrl === ctrl, finish: () => { if (app.ctrl === ctrl) { app.ctrl = null; app.files = []; } } };
}

const resetHooks = new Set<(hadSorting: boolean) => void>();
/** Called when the person closes the sorting on screen for good (not when a new look at files starts). */
export const onReset = (fn: (hadSorting: boolean) => void) => { resetHooks.add(fn); };

export function resetAll() {
  const had = !!app.result;
  app.ctrl?.abort(); app.ctrl = null; app.files = [];
  discardBatch();
  app.result = null; app.entries = []; app.continueFrom = null; app.skipped.clear(); app.notice = null; app.step = 'kiezen';
  resetHooks.forEach((fn) => fn(had));
  emit();
}

/** The person told where they live: remember it, find the trips again from there and rebuild the folders. */
export async function chooseHome(home: Home) {
  await app.memory.saveHome(home);
  const { result } = app;
  if (!result) return;
  result.home = home; result.homeKnown = true;
  result.trips = detectTrips(result.items, home);
  await rebuildEntries();
}
