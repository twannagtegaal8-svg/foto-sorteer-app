export type MediaKind = 'photo' | 'video';
export interface Gps { lat: number; lon: number }
/** Where the person lives: trips are the photos taken far from here. */
export interface Home extends Gps { name: string }
export interface MediaItem {
  id: string; kind: MediaKind; name: string; file: File;
  takenAt: Date | null; gps: Gps | null;
}
export interface Place { name: string; region: string; countryCode: string; lat: number; lon: number }
export interface Trip { id: string; label: string; start: Date; end: Date; itemIds: string[] }
export type Relation = 'familie' | 'vriend' | 'ik' | 'nee';
/** A folder Mapjesmaker learned from the person: its name plus image fingerprints (CLIP embeddings) of photos that belong in it. */
export interface LearnedCategory { name: string; examples: number[][] }
/** `extra` holds more looks of the same person (older photos, other angles), so recognition keeps working as they change. */
export interface PersonRecord { id: string; embedding: number[]; relation: Relation; thumb?: string; extra?: number[][]; /** What the person calls them, e.g. "Oma". */ name?: string }
export interface PlanInput {
  item: MediaItem; tripLabel: string | null; relation: Relation | null; contentLabel: string | null;
}
export interface PlanEntry { itemId: string; dirs: [string, string]; fileName: string }
