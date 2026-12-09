import type { FaceGroup } from '../pipeline/analyze';
import { answerGroup } from '../ui/people';
import type { PersonRecord, Relation } from '../types';
import { faceSimilarity, looksOf, SAME_LOOK } from './faces';
import { revert, snapshot, type Change } from './changes';
import type { MemoryStore } from './memory';

/** One answer in the "who is this?" step, with what it takes to take it back. */
export interface Step {
  groups: FaceGroup[];
  /** Undefined when the question was skipped. */
  relation?: Relation;
  /** What was typed in the name field, to show again when the question comes back. */
  name: string;
  /** What the answer changed in the memory (null for a skip). */
  change: Change | null;
  /** What each group was before it was answered, so it is asked again. */
  prevKnown: (PersonRecord | null)[];
}

/** Answer one or more groups and keep what is needed to take it back. A failure leaves everything as it was. */
export async function answer(log: Step[], memory: MemoryStore, groups: FaceGroup[], relation: Relation, name = ''): Promise<void> {
  const before = await snapshot(memory);
  const prevKnown = groups.map((g) => g.known);
  try {
    for (const g of groups) {
      // The very same face already known under another answer (left over from a correction): that person gets the new
      // answer instead of a second person next to them. Merely similar faces stay separate people, as before.
      const twin = (await memory.load()).find((p) => p.relation !== relation && looksOf(p).some((l) => faceSimilarity(g.embedding, l) >= SAME_LOOK));
      if (twin) await memory.save({ ...twin, relation });
      await answerGroup(g, relation, memory, groups.length === 1 ? name : '');
    }
  } catch (e) {
    await revert(memory, { before, after: await snapshot(memory) }).catch(() => undefined);
    groups.forEach((g, i) => { g.known = prevKnown[i]; });
    throw e;
  }
  log.push({ groups, relation, name, change: { before, after: await snapshot(memory) }, prevKnown });
}

export function skip(log: Step[], skipped: Set<FaceGroup>, group: FaceGroup): void {
  skipped.add(group);
  log.push({ groups: [group], name: '', change: null, prevKnown: [group.known] });
}

export interface Revisit { group: FaceGroup; groups: FaceGroup[]; relation?: Relation; name: string; conflicts: string[] }

/** A question that is asked again; `fromReview`: the person went back from the review of the folders, not from the questions. */
export interface Revisiting extends Revisit { fromReview: boolean }

/**
 * Take the last answer back: the memory goes back to how it was, the question is open again, and the answer that was
 * given comes back so it can be shown. Null when there is nothing to take back. If the memory cannot be restored the
 * error is passed on and nothing has changed (the answer stays in the log).
 */
export async function undoLast(log: Step[], memory: MemoryStore, skipped: Set<FaceGroup>): Promise<Revisit | null> {
  const step = log.at(-1);
  if (!step) return null;
  const { conflicts } = step.change ? await revert(memory, step.change) : { conflicts: [] };
  step.groups.forEach((g, i) => { g.known = step.prevKnown[i]; skipped.delete(g); });
  log.pop();
  return { group: step.groups[0], groups: step.groups, relation: step.relation, name: step.name, conflicts };
}
