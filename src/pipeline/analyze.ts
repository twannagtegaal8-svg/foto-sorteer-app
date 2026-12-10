import { matchLearned, type ContentLabeler } from '../ai/content';
import { isAnimal } from '../ai/labels';
import { propagateLabels } from '../ai/similar';
import type { Box, FaceDetector } from '../ai/faceModel';
import { cropFace, cropFromOriginal, decodeImage, extractFrames } from '../media/frames';
import { readPhotoMetadata } from '../metadata/photo';
import { isScreenshot, SCREENSHOT_LABEL } from './screenshots';
import { dateFromName } from '../metadata/filename';
import { readVideoMetadata } from '../metadata/video';
import { cacheKey, type AnalysisCache, type Seen } from './cache';
import { clusterFacesAsync, matchPerson, weightedMean } from '../people/faces';
import type { MemoryStore } from '../people/memory';
import { ensurePlaces } from '../places/lookup';
import { detectTrips, estimateHome } from '../trips/trips';
import type { Gps, MediaItem, MediaKind, PersonRecord, PlanInput, Relation, Trip } from '../types';

/** `size` is the biggest face's width as a fraction of its image width (used to ask about prominent people first). */
export interface FaceGroup { embedding: number[]; itemIds: string[]; known: PersonRecord | null; thumb: string | null; size?: number }
/** `dateFromFile`: files with no taken date and none in their name; they are filed under the date the file was last changed, which can be a copy date. */
export interface Warnings { undecodable: number; contentOff: boolean; facesOff: boolean; dateFromFile: number }
export interface AnalysisResult {
  items: MediaItem[]; trips: Trip[]; contentLabels: Map<string, string | null>; faceGroups: FaceGroup[]; warnings: Warnings;
  /** Image fingerprints per item, used to learn folders and to find look-alikes while reviewing. */
  embeddings: Map<string, number[]>;
  /** Screenshots and screen recordings: no questions about the people on them, and Mapjesmaker offers to remove them. */
  screenshots: Set<string>;
  /** Where trips start: what the person said (`homeKnown`), or the place where most photos were taken. */
  home: Gps | null; homeKnown: boolean;
  /** Files whose date is only the date the file was last changed. The person can move them to "Onbekend jaar" instead. */
  guessedDates?: Set<string>;
}
export interface Deps {
  labeler: ContentLabeler; faces: FaceDetector; memory: MemoryStore;
  decode?: (file: File) => Promise<ImageBitmap | null>;
  frames?: (file: File) => Promise<ImageBitmap[]>;
  /** Face crop from a video frame. */
  crop?: (image: ImageBitmap, box: number[]) => Promise<string | null>;
  /** Sharp face crop from a photo's full-size original; `analysedWidth` is the width the box was measured at. */
  cropOriginal?: (file: File, box: number[], analysedWidth: number) => Promise<string | null>;
  /** Results of earlier runs for the same files (same name, size and date). Optional. */
  cache?: AnalysisCache;
}
export interface Opts {
  batchSize?: number; signal?: AbortSignal;
  /** How many files are looked at at the same time (the outcome is the same as one by one). */
  parallel?: number; onProgress?: (done: number, total: number) => void;
  /** Called with the running total each time another screenshot turns up. */
  onScreenshots?: (count: number) => void;
  /** Called when the long steps after the files themselves begin, so the screen can say what is going on. */
  onStage?: (stage: 'gezichten') => void;
}

const PHOTO_EXT = /\.(jpe?g|png|heic|heif|webp|gif|avif|tiff?)$/i;
const VIDEO_EXT = /\.(mp4|mov|m4v|webm|avi|mkv|3gp)$/i;
const MAX_THUMBS = 3000; // keeps memory small on huge libraries
const MAX_SHARP_CROPS = 150; // full-size decodes are slow, so only the most frequent people get one
const CROPS_AT_ONCE = 3; // each one holds a full-size photo in memory

export function kindOf(file: File): MediaKind | null {
  if (file.type.startsWith('image/') || PHOTO_EXT.test(file.name)) return 'photo';
  if (file.type.startsWith('video/') || VIDEO_EXT.test(file.name)) return 'video';
  return null;
}

const norm = (v: number[]) => { const n = Math.hypot(...v) || 1; return v.map((x) => x / n); };

/** Photos use their one image; videos look at every extracted frame, vote on the label and average the fingerprints. */
async function describeItem(bitmaps: ImageBitmap[], labeler: ContentLabeler): Promise<{ label: string | null; embedding: number[] | null }> {
  if (!bitmaps.length) return { label: null, embedding: null };
  const seen: { label: string | null; embedding: number[] | null }[] = [];
  for (const b of bitmaps) seen.push(labeler.describe ? await labeler.describe(b) : { label: await labeler.label(b), embedding: null });
  const votes = new Map<string, number>();
  for (const s of seen) if (s.label) votes.set(s.label, (votes.get(s.label) ?? 0) + 1);
  const top = [...votes].sort((a, b) => b[1] - a[1])[0];
  const label = top?.[0] ?? null; // most frames wins; a tie goes to the earliest frame
  const embs = seen.map((s) => s.embedding).filter((e): e is number[] => !!e);
  return { label, embedding: embs.length ? norm(mean(embs)) : null };
}

const mean = (vs: number[][]) => vs[0].map((_, i) => vs.reduce((s, v) => s + v[i], 0) / vs.length);
interface FaceHit { embedding: number[]; itemId: string; box: Box | null; rel: number; thumb: string | null; file: File | null; width: number }
/** `seen` is null for a file that was recognised as a screenshot by its name alone. */
interface Looked { item: MediaItem; shot: boolean; seen: Seen | null; hits: FaceHit[]; dateFromFile: boolean }

export async function analyzeAll(files: File[], deps: Deps, opts: Opts): Promise<AnalysisResult> {
  const { labeler, faces, memory } = deps;
  const decode = deps.decode ?? decodeImage;
  const frames = deps.frames ?? ((f: File) => extractFrames(f));
  const crop = deps.crop ?? cropFace;
  const cropOriginal = deps.cropOriginal ?? cropFromOriginal;
  const batchSize = opts.batchSize ?? 25;
  const media = files.filter((f) => kindOf(f));
  const items: MediaItem[] = [];
  const contentLabels = new Map<string, string | null>();
  const embeddings = new Map<string, number[]>();
  const screenshots = new Set<string>();
  const learned = (await memory.loadCategories()).filter((c) => c.examples.length);
  const faceHits: FaceHit[] = [];
  let undecodable = 0, datesFromFile = 0;
  const guessedDates = new Set<string>();

  /** Everything that can be found out about one file on its own, so several files can be looked at side by side. */
  const look = async (file: File, index: number): Promise<Looked> => {
    const kind = kindOf(file)!;
    const meta = kind === 'photo' ? await readPhotoMetadata(file) : await readVideoMetadata(file);
    const fileDate = file.lastModified > 0 ? new Date(file.lastModified) : null;
    const known = meta.takenAt ?? dateFromName(file.name);
    const dateFromFile = !known && !!fileDate;
    const item: MediaItem = {
      id: `m${index}`, kind, name: file.name, file, takenAt: known ?? fileDate, gps: meta.gps,
    };

    // A file name that says "screenshot" settles it at once: no need to decode it, look at it or search it for faces.
    if (isScreenshot({ name: file.name, label: null })) return { item, shot: true, seen: null, hits: [], dateFromFile };

    // The same photo looked at before (a restart, or the same photos again): reuse what was found.
    const key = kind === 'photo' && deps.cache ? cacheKey(file) : null;
    const cached = key ? await deps.cache!.get(key) : undefined;
    const hiccups = () => (labeler.issues?.() ?? 0) + (faces.issues?.() ?? 0);
    const hiccupsBefore = hiccups();
    let seen: Seen;
    let bitmaps: ImageBitmap[] = [];
    if (cached) seen = cached;
    else {
      bitmaps = kind === 'photo' ? [await decode(file)].filter((b): b is ImageBitmap => !!b) : await frames(file);
      const { label, embedding } = await describeItem(bitmaps, labeler);
      seen = { label, embedding, undecodable: !bitmaps.length, faces: [] };
    }
    const shot = isScreenshot({ name: file.name, label: seen.label, camera: meta.camera });
    const hits: FaceHit[] = [];
    if (cached) {
      if (!shot) for (const f of cached.faces) hits.push({ embedding: f.embedding, itemId: item.id, box: f.box, rel: f.rel, thumb: null, file, width: f.width });
    } else {
      opts.signal?.throwIfAborted();
      for (const b of bitmaps) {
        // Nobody asks who is on a screenshot, so it is not even searched for faces.
        for (const f of shot ? [] : await faces.faces(b)) {
          const width = b.width || 1;
          // Photos get a sharp crop from the original later (best face per person only); video frames are all we have.
          const thumb = kind === 'video' && f.box && faceHits.length < MAX_THUMBS ? await crop(b, f.box) : null;
          const hit: FaceHit = {
            embedding: f.embedding, itemId: item.id, box: f.box, rel: f.box ? f.box[2] / width : 0, thumb,
            file: kind === 'photo' ? file : null, width,
          };
          hits.push(hit);
          seen.faces.push({ embedding: hit.embedding, box: hit.box, rel: hit.rel, width });
        }
        b.close?.();
      }
      // Only keep results from a model that actually worked: a failed or too slow model gives empty ones that would stick.
      if (key && !labeler.isDisabled?.() && !faces.isDisabled?.() && hiccups() === hiccupsBefore) deps.cache!.set(key, seen);
    }
    return { item, shot, seen, hits, dateFromFile };
  };

  /** Adds one file to the result. Always called in the order the files came in. */
  const add = ({ item, shot, seen, hits, dateFromFile }: Looked) => {
    items.push(item);
    if (dateFromFile) { datesFromFile++; guessedDates.add(item.id); }
    if (shot) { screenshots.add(item.id); opts.onScreenshots?.(screenshots.size); }
    if (!seen) { contentLabels.set(item.id, SCREENSHOT_LABEL); return; }
    if (seen.undecodable) undecodable++;
    const { label, embedding } = seen;
    if (embedding) embeddings.set(item.id, embedding);
    // Folders the person taught Mapjesmaker win over the built-in subjects.
    contentLabels.set(item.id, shot ? SCREENSHOT_LABEL : (embedding && matchLearned(embedding, learned)) || label);
    // The face model also fires on animals: one lone "face" in a pet photo is the pet, not a person to ask about.
    if (!(isAnimal(label) && hits.length === 1)) faceHits.push(...hits);
  };

  const ready: (Looked | undefined)[] = [];
  let next = 0, finished = 0, failed = false;
  const lane = async () => {
    while (next < media.length && !failed) {
      opts.signal?.throwIfAborted();
      const index = next++;
      ready[index] = await look(media[index], index);
      opts.signal?.throwIfAborted();
      // Results join in file order, whichever finished first.
      while (ready[items.length]) { const r = ready[items.length]!; ready[items.length] = undefined; add(r); }
      opts.onProgress?.(++finished, media.length); // per file, so the progress bar moves smoothly
      if (finished % batchSize === 0 || finished === media.length) {
        await deps.cache?.flush();
        await new Promise((r) => setTimeout(r, 0)); // let the UI breathe
      }
    }
  };
  try {
    await Promise.all(Array.from({ length: opts.parallel ?? 1 }, () => lane().catch((e) => { failed = true; throw e; })));
  } finally {
    labeler.rest?.(); faces.rest?.();
  }
  opts.signal?.throwIfAborted();

  propagateLabels(contentLabels, embeddings); // shots of one scene end up together

  const people = await memory.load();
  const bests: FaceHit[] = [];
  opts.onStage?.('gezichten');
  const clusters = await clusterFacesAsync(faceHits.map((h) => h.embedding));
  const faceGroups: FaceGroup[] = clusters.map((idxs) => {
    // Big, clear faces say more about who someone is than small ones in the background.
    const embedding = weightedMean(idxs.map((i) => faceHits[i].embedding), idxs.map((i) => Math.max(faceHits[i].rel, 0.03)));
    const best = faceHits[idxs.reduce((a, b) => (faceHits[b].rel > faceHits[a].rel ? b : a), idxs[0])];
    bests.push(best);
    return {
      embedding, thumb: best.thumb, size: best.rel,
      itemIds: [...new Set(idxs.map((i) => faceHits[i].itemId))], known: matchPerson(embedding, people),
    };
  });
  const frequent = faceGroups.map((g, i) => i).sort((a, b) => faceGroups[b].itemIds.length - faceGroups[a].itemIds.length).slice(0, MAX_SHARP_CROPS);
  let at = 0;
  const cutOut = async () => {
    while (at < frequent.length) {
      const i = frequent[at++], best = bests[i];
      if (!best.file || !best.box) continue;
      opts.signal?.throwIfAborted();
      faceGroups[i].thumb = await cropOriginal(best.file, best.box, best.width);
    }
  };
  await Promise.all(Array.from({ length: Math.min(opts.parallel ?? 1, CROPS_AT_ONCE) }, cutOut));

  await ensurePlaces();
  const saved = await memory.loadHome?.().catch(() => null) ?? null;
  const home = saved ?? estimateHome(items);
  return {
    items, trips: detectTrips(items, home), home, homeKnown: !!saved, contentLabels, faceGroups, embeddings, screenshots,
    warnings: { undecodable, contentOff: !!labeler.isDisabled?.(), facesOff: !!faces.isDisabled?.(), dateFromFile: datesFromFile },
    guessedDates,
  };
}

const RANK: Record<Relation, number> = { familie: 4, vriend: 3, ik: 2, nee: 1 };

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
