import { matchPerson } from '../people/faces';
import type { AnalysisResult, FaceGroup } from '../pipeline/analyze';
import type { MediaItem, PersonRecord } from '../types';
import { SESSION_VERSION, type BaseItem, type SavedStep, type SessionBase, type SessionState } from './types';

/** How a file is recognised again after a reload (the same key the analysis cache uses, without its version). */
export const fileKey = (f: { name: string; size: number; modified?: number; lastModified?: number }) => `${f.name}|${f.size}|${f.modified ?? f.lastModified}`;

export function makeBase(result: AnalysisResult, id: string, now: number): SessionBase {
  return {
    v: SESSION_VERSION, id, createdAt: now,
    items: result.items.map((i) => ({ id: i.id, kind: i.kind, name: i.name, size: i.file.size, modified: i.file.lastModified, taken: i.takenAt ? i.takenAt.getTime() : null, gps: i.gps })),
    labels: [...result.contentLabels],
    embeddings: [...result.embeddings].map(([k, v]) => [k, Float32Array.from(v)] as [string, Float32Array]),
    groups: result.faceGroups.map((g) => ({ embedding: Float32Array.from(g.embedding), itemIds: [...g.itemIds], thumb: g.thumb, ...(g.size !== undefined ? { size: g.size } : {}) })),
    screenshots: [...result.screenshots],
  };
}

export interface LiveState {
  result: AnalysisResult; step: SavedStep; moves: ReadonlyMap<string, string>; removed: ReadonlySet<string>; skipped: ReadonlySet<FaceGroup>;
  screenshotChoice: 'remove' | 'keep' | null; continueFromId: string | null;
}

export function makeState(live: LiveState, base: SessionBase, seq: number, writer: string, now: number): SessionState {
  const { result } = live;
  const wasTaken = new Map(base.items.map((i) => [i.id, i.taken]));
  return {
    v: SESSION_VERSION, baseId: base.id, seq, savedAt: now, writer, step: live.step,
    moves: [...live.moves], removed: [...live.removed],
    skipped: result.faceGroups.flatMap((g, i) => (live.skipped.has(g) ? [i] : [])),
    screenshotChoice: live.screenshotChoice, continueFromId: live.continueFromId,
    home: result.home, homeKnown: result.homeKnown,
    trips: result.trips.map((t) => ({ id: t.id, label: t.label, start: t.start.getTime(), end: t.end.getTime(), itemIds: [...t.itemIds] })),
    warnings: { ...result.warnings },
    guessedDates: result.guessedDates ? [...result.guessedDates] : null,
    nulled: result.items.filter((i) => i.takenAt === null && wasTaken.get(i.id) != null).map((i) => i.id),
  };
}

export interface Rebound { found: Map<string, File>; missing: BaseItem[]; extra: File[] }
/** Match the files the person chose again with the ones in the saved sorting. Nothing is read from the files. */
export function rebind(items: BaseItem[], files: File[]): Rebound {
  const pool = new Map<string, File[]>();
  for (const f of files) { const k = fileKey(f); (pool.get(k) ?? pool.set(k, []).get(k)!).push(f); }
  const found = new Map<string, File>(); const missing: BaseItem[] = [];
  for (const it of items) {
    const f = pool.get(fileKey(it))?.shift();
    if (f) found.set(it.id, f); else missing.push(it);
  }
  return { found, missing, extra: [...pool.values()].flat() };
}

export interface Restored {
  result: AnalysisResult; moves: Map<string, string>; removed: Set<string>; skipped: Set<FaceGroup>;
  screenshotChoice: 'remove' | 'keep' | null; continueFromId: string | null; step: SavedStep;
}

/** Rebuild the sorting from what was saved. Files that were not found are left out everywhere, so nothing refers to them. */
export function restore(base: SessionBase, state: SessionState, found: Map<string, File>, people: PersonRecord[]): Restored {
  const has = (id: string) => found.has(id);
  const nulled = new Set(state.nulled);
  const items: MediaItem[] = base.items.filter((i) => has(i.id)).map((i) => ({
    id: i.id, kind: i.kind, name: i.name, file: found.get(i.id)!, takenAt: nulled.has(i.id) || i.taken === null ? null : new Date(i.taken), gps: i.gps,
  }));
  const groups: FaceGroup[] = []; const byIndex = new Map<number, FaceGroup>();
  base.groups.forEach((g, idx) => {
    const itemIds = g.itemIds.filter(has);
    if (!itemIds.length) return;
    const embedding = Array.from(g.embedding);
    const fg: FaceGroup = { embedding, itemIds, known: matchPerson(embedding, people), thumb: g.thumb, ...(g.size !== undefined ? { size: g.size } : {}) };
    groups.push(fg); byIndex.set(idx, fg);
  });
  const result: AnalysisResult = {
    items,
    trips: state.trips.map((t) => ({ id: t.id, label: t.label, start: new Date(t.start), end: new Date(t.end), itemIds: t.itemIds.filter(has) })).filter((t) => t.itemIds.length),
    contentLabels: new Map(base.labels.filter(([id]) => has(id))),
    faceGroups: groups, warnings: { ...state.warnings },
    embeddings: new Map(base.embeddings.filter(([id]) => has(id)).map(([id, v]) => [id, Array.from(v)] as [string, number[]])),
    screenshots: new Set(base.screenshots.filter(has)),
    home: state.home, homeKnown: state.homeKnown,
    ...(state.guessedDates ? { guessedDates: new Set(state.guessedDates.filter(has)) } : {}),
  };
  return {
    result,
    moves: new Map(state.moves.filter(([id]) => has(id))),
    removed: new Set(state.removed.filter(has)),
    skipped: new Set(state.skipped.flatMap((i) => (byIndex.has(i) ? [byIndex.get(i)!] : []))),
    screenshotChoice: state.screenshotChoice, continueFromId: state.continueFromId, step: state.step,
  };
}
