export type MediaKind = 'photo' | 'video';
export interface Gps { lat: number; lon: number }
export interface MediaItem {
  id: string; kind: MediaKind; name: string; file: File;
  takenAt: Date | null; gps: Gps | null;
}
export interface Place { name: string; region: string; countryCode: string; lat: number; lon: number }
export interface Trip { id: string; label: string; start: Date; end: Date; itemIds: string[] }
export type Relation = 'familie' | 'vriend' | 'ik' | 'nee';
/** A folder Mapjes learned from the person: its name plus image fingerprints (CLIP embeddings) of photos that belong in it. */
export interface LearnedCategory { name: string; examples: number[][] }
export interface PersonRecord { id: string; embedding: number[]; relation: Relation; thumb?: string }
export interface PlanInput {
  item: MediaItem; tripLabel: string | null; relation: Relation | null; contentLabel: string | null;
}
export interface PlanEntry { itemId: string; dirs: [string, string]; fileName: string }
