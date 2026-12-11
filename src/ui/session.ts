import { SessionConflict, SessionStore } from '../session/db';
import { makeBase, makeState, rebind, restore } from '../session/snapshot';
import type { SavedStep, SessionBase, Summary } from '../session/types';
import { matchPerson } from '../people/faces';
import type { AnalysisResult } from '../pipeline/analyze';
import { batchSaved } from './saved';
import { app, go, onReset, onTouch, rebuildEntries } from './store';

export type SaveStatus =
  | { kind: 'none' }
  | { kind: 'pending' }
  | { kind: 'saved'; at: number }
  | { kind: 'error'; message: string }
  | { kind: 'conflict'; why: 'live' | 'replaced' };

const DEBOUNCE_MS = 400;
const BEAT_MS = 15_000;
/** Fewer matching files than this and the person most likely chose other photos than the saved sorting is about. */
export const MIN_MATCH = 0.5;

export const session = {
  store: new SessionStore(),
  /** Tells this tab apart from other tabs that have the same page open. */
  tab: typeof crypto !== 'undefined' && crypto.randomUUID ? crypto.randomUUID() : String(Math.random()),
  status: { kind: 'none' } as SaveStatus,
  /** What can be resumed (saved earlier, not open in this tab). */
  saved: null as Summary | null,
  /** A saved sorting exists but could not be read; the reason is for the diagnose report. */
  unreadable: null as string | null,
  base: null as SessionBase | null,
  baseResult: null as AnalysisResult | null,
  stored: null as string | null,
  seq: 0,
  takeover: false,
  lastJson: '',
  timer: 0 as unknown as ReturnType<typeof setTimeout>,
  chain: Promise.resolve(),
};

const listeners = new Set<() => void>();
export const onSessionChange = (fn: () => void) => { listeners.add(fn); };
const setStatus = (s: SaveStatus) => { session.status = s; listeners.forEach((fn) => fn()); };
const notify = () => listeners.forEach((fn) => fn());

/** Quota, privacy mode and the like, in words the person can act on. */
export function explain(e: unknown): string {
  const name = (e as Error)?.name;
  if (name === 'QuotaExceededError') return 'De opslag van je browser is vol. Maak ruimte vrij (bijvoorbeeld met “Wis het fotogeheugen” onder Mensen) en probeer het opnieuw.';
  if (name === 'SecurityError' || name === 'InvalidStateError' || name === 'UnknownError') return 'Deze browser laat Mapjesmaker nu niets bewaren (een privévenster of geblokkeerde sitegegevens).';
  return `Bewaren lukte niet: ${(e as Error)?.message ?? 'onbekende fout'}.`;
}

const stepToSave = (): SavedStep | null => (app.step === 'mensen' ? 'mensen' : app.step === 'controleren' || app.step === 'opslaan' ? 'controleren' : null);
/** Whether the sorting on screen is one that is saved along the way. */
const eligible = () => !!app.result && stepToSave() !== null && !batchSaved();

async function once(): Promise<void> {
  if (!eligible()) return;
  const result = app.result!; const step = stepToSave()!;
  const fresh = session.baseResult !== result || !session.base;
  const base = fresh ? makeBase(result, crypto.randomUUID(), Date.now()) : session.base!;
  const state = makeState({ result, step, moves: app.moves, removed: app.removed, skipped: app.skipped, screenshotChoice: app.screenshotChoice, continueFromId: app.continueFrom?.id ?? null }, base, session.seq + 1, session.tab, Date.now());
  const json = JSON.stringify({ ...state, seq: 0, savedAt: 0 });
  if (!fresh && json === session.lastJson && session.status.kind !== 'error') { if (session.status.kind === 'pending') setStatus({ kind: 'saved', at: state.savedAt }); return; }
  try {
    await session.store.write({ ...(fresh ? { base } : {}), state, tab: session.tab, expectBase: session.stored, takeover: session.takeover });
  } catch (e) {
    if (e instanceof SessionConflict) { setStatus({ kind: 'conflict', why: e.why }); return; }
    setStatus({ kind: 'error', message: explain(e) });
    return;
  }
  session.base = base; session.baseResult = result; session.stored = base.id; session.seq = state.seq; session.lastJson = json; session.takeover = false; session.saved = null;
  setStatus({ kind: 'saved', at: state.savedAt });
}

/** Save now (waits for a save that is already running, so two never overlap). */
export function saveNow(): Promise<void> {
  clearTimeout(session.timer);
  session.chain = session.chain.then(once, once);
  return session.chain;
}

/** Something changed: save shortly, so a burst of changes becomes one write. */
function schedule() {
  if (!eligible() || session.status.kind === 'conflict') return;
  if (session.status.kind !== 'pending') setStatus({ kind: 'pending' });
  clearTimeout(session.timer);
  session.timer = setTimeout(() => { void saveNow(); }, DEBOUNCE_MS);
}

/** Look at what is saved, for the "continue" card. */
export async function refreshSaved(): Promise<void> {
  if (app.result && session.stored) return;
  const peek = await session.store.peek(session.tab);
  session.saved = peek;
  if (!peek) { const r = await session.store.read(); session.unreadable = r.kind === 'corrupt' ? r.reason : null; } else session.unreadable = null;
  notify();
}

/** The person wants to carry on here, even though another tab has the sorting open: that tab stops saving. */
export async function claimHere(): Promise<void> {
  session.takeover = true;
  if (session.status.kind === 'conflict') setStatus({ kind: 'pending' });
  await saveNow();
}

/** Try again after an error. */
export const retrySave = () => { session.lastJson = ''; return saveNow(); };

/** Remove the saved sorting. Used when the person starts over on purpose, or the sorting was written to disk. */
export async function discardSaved(): Promise<void> {
  clearTimeout(session.timer);
  await session.chain.catch(() => undefined);
  try { await session.store.clear(); } catch { /* nothing to remove, or storage blocked */ }
  Object.assign(session, { base: null, baseResult: null, stored: null, seq: 0, lastJson: '', takeover: false, saved: null, unreadable: null });
  setStatus({ kind: 'none' });
}

/** The sorting was written to disk (folder or zip): the work file is not needed any more, and nothing is saved along the way anymore. */
export async function afterSave(): Promise<void> {
  if (session.stored) await discardSaved();
}

/** Called before a new look at files starts. False when the person decided to keep the saved sorting instead. */
export async function beforeNewRun(ask: (s: Summary) => Promise<boolean>): Promise<boolean> {
  if (!session.saved) return true;
  if (!(await ask(session.saved))) return false;
  session.takeover = true; // it is replaced when the new sorting is first saved, not before
  return true;
}

export type ResumeResult =
  | { ok: true; missing: number; extra: number; total: number; step: SavedStep }
  | { ok: false; reason: 'none' | 'unreadable' | 'mismatch'; matched?: number; total?: number };

/** Carry on with the saved sorting, now that the person chose the photos again. Nothing is changed unless it fits. */
export async function resume(files: File[]): Promise<ResumeResult> {
  const r = await session.store.read();
  if (r.kind === 'none') return { ok: false, reason: 'none' };
  if (r.kind === 'corrupt') { session.unreadable = r.reason; notify(); return { ok: false, reason: 'unreadable' }; }
  const { base, state } = r;
  const { found, missing, extra } = rebind(base.items, files);
  const total = base.items.length;
  if (found.size / total < MIN_MATCH) return { ok: false, reason: 'mismatch', matched: found.size, total };
  const people = await app.memory.load();
  const back = restore(base, state, found, people);
  for (const g of back.result.faceGroups) g.known = matchPerson(g.embedding, people);
  const history = back.continueFromId ? await app.history.get(back.continueFromId).catch(() => undefined) : undefined;
  app.ctrl?.abort(); app.ctrl = null; app.files = [];
  app.result = back.result; app.moves = back.moves; app.removed = back.removed; app.skipped = back.skipped;
  app.screenshotChoice = back.screenshotChoice; app.continueFrom = history ?? null;
  app.answers.length = 0; app.undone.length = 0; app.correctionBase = null;
  await rebuildEntries();
  // The saved base is only reused when nothing was left out: group positions in the state refer to it.
  Object.assign(session, { base: missing.length ? null : base, baseResult: missing.length ? null : back.result, stored: base.id, seq: state.seq, takeover: true, lastJson: '', saved: null, unreadable: null });
  go(back.step);
  setStatus({ kind: 'pending' });
  await saveNow();
  return { ok: true, missing: missing.length, extra: extra.length, total, step: back.step };
}

let started = false;
/** Hook the autosave into the app. Safe to call more than once. */
export function initSession() {
  if (started) return; started = true;
  onTouch(schedule);
  onReset((had) => { if (had) void discardSaved(); });
  const flush = () => { if (eligible() && session.status.kind === 'pending') void saveNow(); };
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') flush(); else void refreshSaved();
  });
  window.addEventListener('pagehide', flush);
  setInterval(async () => {
    if (!session.stored || !eligible()) return;
    try { if ((await session.store.beat(session.tab)) === 'lost' && session.status.kind !== 'conflict') setStatus({ kind: 'conflict', why: 'live' }); } catch { /* the next save reports it */ }
  }, BEAT_MS);
  void refreshSaved();
}

