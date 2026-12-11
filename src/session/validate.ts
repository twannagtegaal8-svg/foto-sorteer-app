import { SESSION_VERSION, type SessionBase, type SessionState } from './types';

const isObj = (x: unknown): x is Record<string, unknown> => typeof x === 'object' && x !== null;

/** Why a saved sorting cannot be used, or null when it can. Only checks what would make the restored sorting inconsistent. */
export function problem(base: unknown, state: unknown): string | null {
  if (!isObj(base) || !isObj(state)) return 'ontbrekend';
  const b = base as unknown as SessionBase, s = state as unknown as SessionState;
  if (b.v !== SESSION_VERSION || s.v !== SESSION_VERSION) return 'andere versie';
  if (s.baseId !== b.id) return 'toestand hoort bij een andere basis';
  if (!Array.isArray(b.items) || !Array.isArray(b.groups) || !Array.isArray(b.labels) || !Array.isArray(b.embeddings) || !Array.isArray(b.screenshots)) return 'basis onvolledig';
  if (!Array.isArray(s.moves) || !Array.isArray(s.removed) || !Array.isArray(s.skipped) || !Array.isArray(s.trips) || !Array.isArray(s.nulled)) return 'toestand onvolledig';
  if (s.step !== 'mensen' && s.step !== 'controleren') return 'onbekende stap';
  if (!Number.isFinite(s.seq)) return 'volgnummer ontbreekt';
  const ids = new Set(b.items.map((i) => i?.id));
  if (!b.items.length || ids.size !== b.items.length || [...ids].some((x) => typeof x !== 'string')) return 'bestanden kloppen niet';
  if (b.items.some((i) => typeof i.name !== 'string' || !Number.isFinite(i.size) || !Number.isFinite(i.modified))) return 'bestandsgegevens kloppen niet';
  if (b.groups.some((g) => !g || !Array.isArray(g.itemIds) || !g.embedding || !g.itemIds.every((id) => ids.has(id)))) return 'gezichtsgroepen verwijzen naar onbekende bestanden';
  if (s.skipped.some((i) => !Number.isInteger(i) || i < 0 || i >= b.groups.length)) return 'overgeslagen verwijst naar onbekende groep';
  return null;
}
