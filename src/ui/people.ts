import type { FaceGroup } from '../pipeline/analyze';
import type { MemoryStore } from '../people/memory';
import type { PersonRecord, Relation } from '../types';

/** Biggest unanswered group first; known and skipped groups never come back. */
export function nextQuestion(groups: FaceGroup[], skipped: Set<FaceGroup>): FaceGroup | null {
  return groups.filter((g) => !g.known && !skipped.has(g)).sort((a, b) => b.itemIds.length - a.itemIds.length)[0] ?? null;
}

export async function answerGroup(group: FaceGroup, relation: Relation, memory: MemoryStore): Promise<PersonRecord> {
  const person: PersonRecord = { id: crypto.randomUUID(), embedding: group.embedding, relation, ...(group.thumb ? { thumb: group.thumb } : {}) };
  await memory.save(person);
  group.known = person;
  return person;
}
