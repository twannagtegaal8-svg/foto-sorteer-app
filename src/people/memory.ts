import { createStore, del, entries, set, get, type UseStore } from 'idb-keyval';
import type { PersonRecord, Relation } from '../types';

const RELATIONS: Relation[] = ['familie', 'vriend', 'ik', 'nee'];
const bad = () => new Error('Dit is geen geldig geheugenbestand.');

function isPerson(p: unknown): p is PersonRecord {
  const r = p as PersonRecord;
  return !!r && typeof r.id === 'string' && Array.isArray(r.embedding) &&
    r.embedding.every((n) => typeof n === 'number') && RELATIONS.includes(r.relation) &&
    (r.thumb === undefined || typeof r.thumb === 'string');
}

export class MemoryStore {
  private store: UseStore;
  constructor(dbName = 'foto-sorteer-geheugen') { this.store = createStore(dbName, 'personen'); }

  async load(): Promise<PersonRecord[]> {
    return (await entries<string, PersonRecord>(this.store)).map(([, v]) => v);
  }
  async save(p: PersonRecord): Promise<void> { await set(p.id, p, this.store); }
  async setRelation(id: string, relation: Relation): Promise<void> {
    const p = await get<PersonRecord>(id, this.store);
    if (!p) throw new Error(`Onbekende persoon: ${id}`);
    await set(id, { ...p, relation }, this.store);
  }
  async remove(id: string): Promise<void> { await del(id, this.store); }

  async exportJson(): Promise<string> {
    return JSON.stringify({ versie: 1, personen: await this.load() });
  }
  async importJson(json: string): Promise<void> {
    let data: { personen?: unknown };
    try { data = JSON.parse(json); } catch { throw bad(); }
    if (!data || !Array.isArray(data.personen) || !data.personen.every(isPerson)) throw bad();
    for (const p of data.personen as PersonRecord[]) await this.save(p); // validated first: all or nothing
  }
}
