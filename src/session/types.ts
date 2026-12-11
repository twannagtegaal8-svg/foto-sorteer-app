import type { Gps, MediaKind } from '../types';
import type { Warnings } from '../pipeline/analyze';

/** Raise when the layout of a saved sorting changes: older ones are then not used (and not touched). */
export const SESSION_VERSION = 1;

export interface BaseItem { id: string; kind: MediaKind; name: string; size: number; modified: number; taken: number | null; gps: Gps | null }

/**
 * What a look at the photos produced and nothing changes afterwards. It is written once per sorting; the photos
 * themselves are never stored, only how to recognise them again (name, size, date).
 */
export interface SessionBase {
  v: number; id: string; createdAt: number;
  items: BaseItem[];
  labels: [string, string | null][];
  embeddings: [string, Float32Array][];
  groups: { embedding: Float32Array; itemIds: string[]; thumb: string | null; size?: number }[];
  screenshots: string[];
}

export type SavedStep = 'mensen' | 'controleren';

/** What the person changes while working. Small, so it can be written after every change. */
export interface SessionState {
  v: number; baseId: string; seq: number; savedAt: number; writer: string;
  step: SavedStep;
  moves: [string, string][];
  removed: string[];
  /** Positions in `base.groups` of the people the person skipped. */
  skipped: number[];
  screenshotChoice: 'remove' | 'keep' | null;
  continueFromId: string | null;
  home: Gps | null; homeKnown: boolean;
  trips: { id: string; label: string; start: number; end: number; itemIds: string[] }[];
  warnings: Warnings;
  guessedDates: string[] | null;
  /** Files that were moved to "Onbekend jaar": their date is gone on purpose. */
  nulled: string[];
}

export interface Summary { savedAt: number; step: SavedStep; count: number; photos: number; videos: number; folders: number | null; writer: string; live: boolean }
