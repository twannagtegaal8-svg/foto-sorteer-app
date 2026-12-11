import type { FaceGroup } from '../pipeline/analyze';
import { MATCH_THRESHOLD, nearestPerson, personSimilarity, withLook } from '../people/faces';
import type { MemoryStore } from '../people/memory';
import type { PersonRecord, Relation } from '../types';

/** Most frequent person first (bigger face breaks ties); known and skipped groups never come back. */
export function nextQuestion(groups: FaceGroup[], skipped: Set<FaceGroup>): FaceGroup | null {
  return groups.filter((g) => !g.known && !skipped.has(g))
    .sort((a, b) => b.itemIds.length - a.itemIds.length || (b.size ?? 0) - (a.size ?? 0))[0] ?? null;
}

/** Other unanswered people on the same single photo, for a group photo's "everyone here" shortcut. */
export function groupPeers(group: FaceGroup, groups: FaceGroup[], skipped: Set<FaceGroup>): FaceGroup[] {
  if (group.itemIds.length !== 1) return [];
  const id = group.itemIds[0];
  return groups.filter((g) => g !== group && !g.known && !skipped.has(g) && g.itemIds.includes(id));
}

export async function answerMany(groups: FaceGroup[], relation: Relation, memory: MemoryStore): Promise<void> {
  for (const g of groups) await answerGroup(g, relation, memory);
}

export async function answerGroup(group: FaceGroup, relation: Relation, memory: MemoryStore, name = ''): Promise<PersonRecord> {
  const given = name.trim().slice(0, 60);
  // Someone who looks a lot like a person already known with the same answer is that person in another look: add it to them.
  const near = nearestPerson(group.embedding, await memory.load(), relation);
  // Typing another name for a face that is only alike (not a match) means it is somebody else: never rename them away.
  const lower = (n: string) => n.toLocaleLowerCase('nl');
  const somebodyElse = !!near?.name && !!given && lower(near.name) !== lower(given) && personSimilarity(group.embedding, near) < MATCH_THRESHOLD;
  if (near && !somebodyElse) {
    const looked = withLook(near, group.embedding);
    const updated = given ? { ...looked, name: given } : looked;
    if (updated !== near) await memory.save(updated);
    group.known = updated;
    return updated;
  }
  const person: PersonRecord = { id: crypto.randomUUID(), embedding: group.embedding, relation, ...(group.thumb ? { thumb: group.thumb } : {}), ...(given ? { name: given } : {}) };
  await memory.save(person);
  group.known = person;
  return person;
}
