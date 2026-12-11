import { keepIn, type Keep } from './keep';
import type { Home, LearnedCategory, PersonRecord, Relation } from '../types';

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
function isHome(h: unknown): h is Home {
  const r = h as Home;
  return !!r && typeof r.name === 'string' && Number.isFinite(r.lat) && Number.isFinite(r.lon);
}

function isPerson(p: unknown): p is PersonRecord {
  const r = p as PersonRecord;
  return !!r && typeof r.id === 'string' && Array.isArray(r.embedding) &&
    r.embedding.every((n) => typeof n === 'number') && RELATIONS.includes(r.relation) &&
    (r.thumb === undefined || typeof r.thumb === 'string') && (r.name === undefined || typeof r.name === 'string') &&
    (r.extra === undefined || (Array.isArray(r.extra) && r.extra.every((e) => Array.isArray(e) && e.every((n) => typeof n === 'number'))));
}

export class MemoryStore {
  private store: Keep<PersonRecord>;
  private cats: Keep<LearnedCategory>;
  private settings: Keep<Home>;
  constructor(dbName = 'foto-sorteer-geheugen') {
    this.store = keepIn(dbName, 'personen');
    this.cats = keepIn(`${dbName}-mappen`, 'mappen'); // a second database: one store per database keeps old data untouched
    this.settings = keepIn(`${dbName}-instellingen`, 'instellingen');
  }

  async load(): Promise<PersonRecord[]> { return this.store.values(); }
  /** How many people are remembered; reads only the keys, so it stays cheap with hundreds of people. */
  async count(): Promise<number> { return this.store.count(); }
  async save(p: PersonRecord): Promise<void> { await this.store.set(p.id, p); }
  async setRelation(id: string, relation: Relation): Promise<void> {
    const p = await this.store.get(id);
    if (!p) throw new Error(`Onbekende persoon: ${id}`);
    await this.store.set(id, { ...p, relation });
  }
  /** Give someone a name; an empty name takes it away again. */
  async rename(id: string, name: string): Promise<void> {
    const p = await this.store.get(id);
    if (!p) throw new Error(`Onbekende persoon: ${id}`);
    const { name: _old, ...rest } = p;
    const clean = name.trim().slice(0, 60);
    await this.store.set(id, clean ? { ...rest, name: clean } : rest);
  }
  async remove(id: string): Promise<void> { await this.store.del(id); }

  /** Folders Mapjesmaker has learned, or that the person added by hand (those have no examples yet). */
  async loadCategories(): Promise<LearnedCategory[]> {
    return (await this.cats.values()).sort((a, b) => a.name.localeCompare(b.name, 'nl'));
  }
  async addCategory(name: string): Promise<void> {
    const key = name.trim();
    if (key && !(await this.cats.get(key))) await this.cats.set(key, { name: key, examples: [] });
  }
  /** Teach a folder what belongs in it. Near-identical fingerprints are skipped; the oldest are dropped past the limit. */
  async addExamples(name: string, embeddings: number[][]): Promise<void> {
    const key = name.trim();
    if (!key) return;
    const cur = (await this.cats.get(key)) ?? { name: key, examples: [] };
    const examples = [...cur.examples];
    for (const e of embeddings) if (!examples.some((x) => cosine(x, e) > DUPLICATE)) examples.push(e);
    await this.cats.set(key, { name: key, examples: examples.slice(-MAX_EXAMPLES) });
  }
  async removeCategory(name: string): Promise<void> { await this.cats.del(name); }

  /** Where the person lives (chosen once), so trips are found even when a batch holds only holiday photos. */
  async loadHome(): Promise<Home | null> {
    const h = await this.settings.get('thuis');
    return isHome(h) ? h : null;
  }
  async saveHome(home: Home): Promise<void> { await this.settings.set('thuis', { name: home.name, lat: home.lat, lon: home.lon }); }
  async clearHome(): Promise<void> { await this.settings.del('thuis'); }

  async exportJson(): Promise<string> {
    return JSON.stringify({ versie: 3, personen: await this.load(), mappen: await this.loadCategories(), thuis: await this.loadHome() });
  }
  async importJson(json: string): Promise<void> {
    let data: { personen?: unknown; mappen?: unknown; thuis?: unknown };
    try { data = JSON.parse(json); } catch { throw bad(); }
    if (!data || !Array.isArray(data.personen) || !data.personen.every(isPerson)) throw bad();
    if (data.mappen !== undefined && !(Array.isArray(data.mappen) && data.mappen.every(isCategory))) throw bad();
    if (data.thuis != null && !isHome(data.thuis)) throw bad();
    for (const p of data.personen as PersonRecord[]) await this.save(p); // validated first: all or nothing
    if (data.thuis) await this.saveHome(data.thuis as Home);
    for (const c of (data.mappen ?? []) as LearnedCategory[]) await this.addExamples(c.name, c.examples).then(() => this.addCategory(c.name));
  }
}
