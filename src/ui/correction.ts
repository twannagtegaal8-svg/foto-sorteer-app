import { answer, skip, undoLast, type Revisiting } from '../people/answerLog';
import type { FaceGroup } from '../pipeline/analyze';
import type { PlanEntry, Relation } from '../types';
import { app, go, rebuildEntries } from './store';
import { plural } from './words';

/** How many files ended up in another folder. */
export function folderChanges(before: PlanEntry[], after: PlanEntry[]): number {
  const was = new Map(before.map((e) => [e.itemId, e.dirs.join('/')]));
  return after.filter((e) => was.has(e.itemId) && was.get(e.itemId) !== e.dirs.join('/')).length;
}

/** Once a question is answered again, what was taken back for it is no longer pending. */
const settled = (groups: FaceGroup[]) => { app.undone = app.undone.filter((u) => !u.groups.some((g) => groups.includes(g))); };

/** The question to ask now: the answer taken back last first, otherwise the next unanswered one. */
export const pendingRevisit = (): Revisiting | null => [...app.undone].reverse().find((u) => u.groups.every((g) => !g.known)) ?? null;
/** What was answered before for this question, if it was taken back. */
export const earlierAnswer = (group: FaceGroup): Revisiting | null => app.undone.find((u) => u.groups.includes(group)) ?? null;

export async function answerStep(group: FaceGroup, relation: Relation, name = ''): Promise<void> {
  await answer(app.answers, app.memory, [group], relation, name);
  settled([group]);
}
export async function answerSteps(groups: FaceGroup[], relation: Relation): Promise<void> {
  await answer(app.answers, app.memory, groups, relation);
  settled(groups);
}
export function skipStep(group: FaceGroup): void {
  skip(app.answers, app.skipped, group);
  settled([group]);
}

/** Put every answer that was taken back (and not given again) back as it was, oldest first. Used by "Laat het zoals het was". */
export async function restoreUndone(): Promise<void> {
  for (const u of [...app.undone].reverse()) {
    if (u.groups.some((g) => g.known)) continue;
    if (!u.relation) skipStep(u.group);
    else if (u.groups.length > 1) await answerSteps(u.groups, u.relation);
    else await answerStep(u.group, u.relation, u.name);
  }
}

/**
 * "Vorige persoon": take the last answer back and ask that question again, with the answer that was given.
 * Folders, names and moves made by hand are not touched here. False when there is nothing to go back to.
 * If the memory cannot be restored this throws and nothing has changed.
 */
export async function backOnePerson(from: 'mensen' | 'controleren'): Promise<boolean> {
  const back = await undoLast(app.answers, app.memory, app.skipped);
  if (!back) return false;
  if (from === 'controleren' && !app.correctionBase) app.correctionBase = app.entries;
  app.undone.push({ ...back, fromReview: from === 'controleren' || !!app.correctionBase });
  return true;
}

/** The questions are done (or the person had enough): fold the answers into the folders and show them. */
export async function finishAnswering(): Promise<void> {
  const base = app.correctionBase;
  app.undone.length = 0; app.correctionBase = null;
  await rebuildEntries();
  if (!base) { go('controleren'); return; }
  const n = folderChanges(base, app.entries);
  go('controleren', {
    kind: 'info',
    text: `Je correctie is verwerkt. ${n ? `${plural(n, 'bestand staat', 'bestanden staan')} nu in een andere map.` : 'Er is geen enkel bestand van map veranderd.'} Je mapnamen en handmatige verplaatsingen zijn bewaard. Niet goed? Kies Vorige persoon om het terug te zetten.`,
  });
}
