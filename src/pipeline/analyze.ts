import type { ContentLabeler } from '../ai/content';
import type { Box, FaceDetector } from '../ai/faceModel';
import { cropFace, decodeImage, extractFrames } from '../media/frames';
import { readPhotoMetadata } from '../metadata/photo';
import { readVideoMetadata } from '../metadata/video';
import { clusterFaces, matchPerson } from '../people/faces';
import type { MemoryStore } from '../people/memory';
import { detectTrips, estimateHome } from '../trips/trips';
import type { MediaItem, MediaKind, PersonRecord, PlanInput, Relation, Trip } from '../types';

export interface FaceGroup { embedding: number[]; itemIds: string[]; known: PersonRecord | null; thumb: string | null }
export interface Warnings { undecodable: number; contentOff: boolean; facesOff: boolean }
export interface AnalysisResult {
  items: MediaItem[]; trips: Trip[]; contentLabels: Map<string, string | null>; faceGroups: FaceGroup[]; warnings: Warnings;
}
export interface Deps {
  labeler: ContentLabeler; faces: FaceDetector; memory: MemoryStore;
  decode?: (file: File) => Promise<ImageBitmap | null>;
  frames?: (file: File) => Promise<ImageBitmap[]>;
  crop?: (image: ImageBitmap, box: number[]) => Promise<string | null>;
}
export interface Opts { batchSize?: number; signal?: AbortSignal; onProgress?: (done: number, total: number) => void }

const PHOTO_EXT = /\.(jpe?g|png|heic|heif|webp|gif|avif|tiff?)$/i;
const VIDEO_EXT = /\.(mp4|mov|m4v|webm|avi|mkv|3gp)$/i;
const MAX_THUMBS = 3000; // keeps memory small on huge libraries

export function kindOf(file: File): MediaKind | null {
  if (file.type.startsWith('image/') || PHOTO_EXT.test(file.name)) return 'photo';
  if (file.type.startsWith('video/') || VIDEO_EXT.test(file.name)) return 'video';
  return null;
}

const mean = (vs: number[][]) => vs[0].map((_, i) => vs.reduce((s, v) => s + v[i], 0) / vs.length);
const area = (b: Box | null) => (b ? b[2] * b[3] : 0);

export async function analyzeAll(files: File[], deps: Deps, opts: Opts): Promise<AnalysisResult> {
  const { labeler, faces, memory } = deps;
  const decode = deps.decode ?? decodeImage;
  const frames = deps.frames ?? ((f: File) => extractFrames(f));
  const crop = deps.crop ?? cropFace;
  const batchSize = opts.batchSize ?? 25;
  const media = files.filter((f) => kindOf(f));
  const items: MediaItem[] = [];
  const contentLabels = new Map<string, string | null>();
  const faceHits: { embedding: number[]; itemId: string; box: Box | null; thumb: string | null }[] = [];
  let undecodable = 0;

  for (let start = 0; start < media.length; start += batchSize) {
    for (const file of media.slice(start, start + batchSize)) {
      opts.signal?.throwIfAborted();
      const kind = kindOf(file)!;
      const meta = kind === 'photo' ? await readPhotoMetadata(file) : await readVideoMetadata(file);
      const fileDate = file.lastModified > 0 ? new Date(file.lastModified) : null;
      const item: MediaItem = {
        id: `m${items.length}`, kind, name: file.name, file, takenAt: meta.takenAt ?? fileDate, gps: meta.gps,
      };
      items.push(item);

      const bitmaps = kind === 'photo' ? [await decode(file)].filter((b): b is ImageBitmap => !!b) : await frames(file);
      if (!bitmaps.length) undecodable++;
      contentLabels.set(item.id, bitmaps.length ? await labeler.label(bitmaps[0]) : null);
      for (const b of bitmaps) {
        for (const f of await faces.faces(b)) {
          const thumb = f.box && faceHits.length < MAX_THUMBS ? await crop(b, f.box) : null;
          faceHits.push({ embedding: f.embedding, itemId: item.id, box: f.box, thumb });
        }
        b.close?.();
      }
    }
    opts.onProgress?.(Math.min(start + batchSize, media.length), media.length);
    await new Promise((r) => setTimeout(r, 0)); // let the UI breathe
  }

  const people = await memory.load();
  const faceGroups: FaceGroup[] = clusterFaces(faceHits.map((h) => h.embedding)).map((idxs) => {
    const embedding = mean(idxs.map((i) => faceHits[i].embedding));
    const best = idxs.reduce((a, b) => (area(faceHits[b].box) > area(faceHits[a].box) ? b : a), idxs[0]);
    return {
      embedding, thumb: faceHits[best].thumb,
      itemIds: [...new Set(idxs.map((i) => faceHits[i].itemId))], known: matchPerson(embedding, people),
    };
  });

  return {
    items, trips: detectTrips(items, estimateHome(items)), contentLabels, faceGroups,
    warnings: { undecodable, contentOff: !!labeler.isDisabled?.(), facesOff: !!faces.isDisabled?.() },
  };
}

const RANK: Record<Relation, number> = { familie: 3, vriend: 2, nee: 1 };

/** Combine analysis with the (possibly just answered) people into planner input. Unanswered groups are ignored. */
export function buildPlanInputs(result: AnalysisResult, people: PersonRecord[]): PlanInput[] {
  const relationOf = new Map<string, Relation>();
  for (const g of result.faceGroups) {
    const p = matchPerson(g.embedding, people);
    if (!p) continue;
    for (const id of g.itemIds) {
      const cur = relationOf.get(id);
      if (!cur || RANK[p.relation] > RANK[cur]) relationOf.set(id, p.relation);
    }
  }
  const tripOf = new Map<string, string>();
  for (const t of result.trips) for (const id of t.itemIds) tripOf.set(id, t.label);
  return result.items.map((item) => ({
    item, tripLabel: tripOf.get(item.id) ?? null,
    relation: relationOf.get(item.id) ?? null, contentLabel: result.contentLabels.get(item.id) ?? null,
  }));
}
