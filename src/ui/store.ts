import { createClipLabeler } from '../ai/content';
import { createFaceDetector } from '../ai/faceModel';
import { MemoryStore } from '../people/memory';
import { buildPlanInputs, type AnalysisResult, type FaceGroup } from '../pipeline/analyze';
import { buildPlan } from '../plan/plan';
import type { PlanEntry } from '../types';
import { clearThumbs } from './thumbs';

export type Step = 'kiezen' | 'bezig' | 'mensen' | 'controleren' | 'opslaan';
export const STEPS: { id: Step; label: string }[] = [
  { id: 'kiezen', label: 'Kiezen' }, { id: 'bezig', label: 'Bekijken' }, { id: 'mensen', label: 'Mensen' },
  { id: 'controleren', label: 'Controleren' }, { id: 'opslaan', label: 'Opslaan' },
];
export interface Notice { kind: 'info' | 'warn' | 'error'; text: string }

export const app = {
  memory: new MemoryStore(),
  labeler: createClipLabeler(),
  faces: createFaceDetector(),
  step: 'kiezen' as Step,
  result: null as AnalysisResult | null,
  entries: [] as PlanEntry[],
  skipped: new Set<FaceGroup>(),
  notice: null as Notice | null,
  ctrl: null as AbortController | null,
  onProgress: null as ((done: number, total: number) => void) | null,
};

const listeners = new Set<() => void>();
export const onChange = (fn: () => void) => { listeners.add(fn); };
export const emit = () => listeners.forEach((fn) => fn());
export const go = (step: Step, notice: Notice | null = null) => { app.step = step; app.notice = notice; emit(); };
export const fileMap = () => new Map((app.result?.items ?? []).map((i) => [i.id, i.file]));

/** Recompute folders from the analysis and the current people answers (drops manual renames/moves). */
export async function rebuildEntries() {
  if (!app.result) return;
  app.entries = buildPlan(buildPlanInputs(app.result, await app.memory.load()));
}

const discardHooks = new Set<() => void>();
/** Views with their own remembered state (selection, open folder) register here so they forget it with the results. */
export const onDiscard = (fn: () => void) => { discardHooks.add(fn); };
/** Forget everything about the current batch of files: previews, selections, open folder. */
export function discardBatch() { clearThumbs(); discardHooks.forEach((fn) => fn()); }

export function resetAll() {
  discardBatch();
  app.result = null; app.entries = []; app.skipped.clear(); app.notice = null; app.step = 'kiezen';
  emit();
}
