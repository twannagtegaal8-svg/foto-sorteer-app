import { createStore, del, entries, set, get, type UseStore } from 'idb-keyval';
import type { LearnedCategory, PersonRecord, Relation } from '../types';

const RELATIONS: Relation[] = ['familie', 'vriend', 'ik', 'nee'];
/** Fingerprints kept per learned folder: enough to recognise it, few enough to stay fast and small. */
export const MAX_EXAMPLES = 24;
const DUPLICATE = 0.985;
const cosine = (a: number[], b: number[]) => { let d = 0; for (let i = 0; i < a.length; i++) d += a[i] * b[i]; return d; };
function isCategory(c: unknown): c is LearnedCategory {
  const r = c as LearnedCategory;
  return !!r && typeof r.name === 'string' && !!r.name.trim() && Array.isArray(r.examples) &&
    r.examples.every((e) => Array.isArray(e) && e.every((n) => typeof n === 'number'));
}
const bad = () => new Error('Dit is geen geldig geheugenbestand.');

function isPerson(p: unknown): p is PersonRecord {
  const r = p as PersonRecord;
  return !!r && typeof r.id === 'string' && Array.isArray(r.embedding) &&
    r.embedding.every((n) => typeof n === 'number') && RELATIONS.includes(r.relation) &&
    (r.thumb === undefined || typeof r.thumb === 'string') &&
    (r.extra === undefined || (Array.isArray(r.extra) && r.extra.every((e) => Array.isArray(e) && e.every((n) => typeof n === 'number'))));
}

export class MemoryStore {
  private store: UseStore;
  private cats: UseStore;
  constructor(dbName = 'foto-sorteer-geheugen') {
    this.store = createStore(dbName, 'personen');
    this.cats = createStore(`${dbName}-mappen`, 'mappen'); // a second database: one store per database keeps old data untouched
  }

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

  /** Folders Mapjesmaker has learned, or that the person added by hand (those have no examples yet). */
  async loadCategories(): Promise<LearnedCategory[]> {
    return (await entries<string, LearnedCategory>(this.cats)).map(([, v]) => v).sort((a, b) => a.name.localeCompare(b.name, 'nl'));
  }
  async addCategory(name: string): Promise<void> {
    const key = name.trim();
    if (key && !(await get(key, this.cats))) await set(key, { name: key, examples: [] }, this.cats);
  }
  /** Teach a folder what belongs in it. Near-identical fingerprints are skipped; the oldest are dropped past the limit. */
  async addExamples(name: string, embeddings: number[][]): Promise<void> {
    const key = name.trim();
    if (!key) return;
    const cur = (await get<LearnedCategory>(key, this.cats)) ?? { name: key, examples: [] };
    const examples = [...cur.examples];
    for (const e of embeddings) if (!examples.some((x) => cosine(x, e) > DUPLICATE)) examples.push(e);
    await set(key, { name: key, examples: examples.slice(-MAX_EXAMPLES) }, this.cats);
  }
  async removeCategory(name: string): Promise<void> { await del(name, this.cats); }

  async exportJson(): Promise<string> {
    return JSON.stringify({ versie: 2, personen: await this.load(), mappen: await this.loadCategories() });
  }
  async importJson(json: string): Promise<void> {
    let data: { personen?: unknown; mappen?: unknown };
    try { data = JSON.parse(json); } catch { throw bad(); }
    if (!data || !Array.isArray(data.personen) || !data.personen.every(isPerson)) throw bad();
    if (data.mappen !== undefined && !(Array.isArray(data.mappen) && data.mappen.every(isCategory))) throw bad();
    for (const p of data.personen as PersonRecord[]) await this.save(p); // validated first: all or nothing
    for (const c of (data.mappen ?? []) as LearnedCategory[]) await this.addExamples(c.name, c.examples).then(() => this.addCategory(c.name));
  }
}
