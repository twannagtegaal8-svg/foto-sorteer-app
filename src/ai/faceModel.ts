import { createPool, deviceLanes, workerHand } from './pool';
import { TIMED_OUT, createStrikes, withTimeout } from './timeout';

export type Box = [number, number, number, number]; // x, y, width, height in image pixels
export interface DetectedFace { embedding: number[]; box: Box | null }
export interface FaceDetector {
  faces(image: ImageBitmap): Promise<DetectedFace[]>;
  /** True once recognition was switched off (model failed, or hung several times in a row). */
  isDisabled?(): boolean;
  /** How many photos so far came back empty because the model was too slow; a result made during such a hiccup must not be kept. */
  issues?(): number;
  /** Start loading the models already, e.g. while the person is still picking files. Never throws. */
  warm?(): void;
  /** Try again after an earlier failure or time-out (called when a new batch starts). */
  retry?(): void;
  /** A batch is done: give back the memory of the extra copies of the models. */
  rest?(): void;
}

const MIN_FACE_PX = 48;
const MIN_FACE_SCORE = 0.6;
/** The face models are part of this website (public/models/human), so recognition does not depend on anyone else's server. */
const localModels = () => new URL('models/human/', document.baseURI).href;
const BACKUP_URL = 'https://vladmandic.github.io/human-models/models/'; // only if our own copy cannot be read; weights only, photos never leave the device
const LOAD_TIMEOUT_MS = 600_000; // first run downloads the models (a slow phone connection needs time)
const DETECT_TIMEOUT_MS = 30_000;

interface Found { face: { embedding?: number[]; box: number[]; size: number[]; score: number }[] }
interface HumanLike { detect(image: ImageBitmap): Promise<Found>; rest?(): void; close?(): void }

/** The face models, loaded in whatever thread this runs in. */
export async function loadHuman(modelBases: string[]) {
  const { Human } = await import('@vladmandic/human');
  const make = (modelBasePath: string) => new Human({
    backend: 'webgl',
    cacheSensitivity: 0, // every photo on its own merits: never reuse what was found on the one before
    modelBasePath,
    // No picture filters are used, and leaving the library's filter step on lets a first small picture (a video frame)
    // spoil what is found on every picture after it.
    filter: { enabled: false },
    face: {
      enabled: true,
      detector: { rotation: false, maxDetected: 10 },
      mesh: { enabled: true }, iris: { enabled: false }, emotion: { enabled: false },
      description: { enabled: true },
    },
    body: { enabled: false }, hand: { enabled: false }, object: { enabled: false }, gesture: { enabled: false },
  });
  let failure: unknown;
  for (const base of modelBases) {
    try { const h = make(base); await h.load(); return h; } catch (e) { failure = e; }
  }
  throw failure;
}

const modelBases = () => [localModels(), BACKUP_URL];

async function inWorkers(): Promise<HumanLike> {
  if (typeof Worker === 'undefined' || typeof OffscreenCanvas === 'undefined') throw new Error('no worker');
  const pool = await createPool(
    () => workerHand<ImageBitmap, Found>(new Worker(new URL('./faceWorker.ts', import.meta.url), { type: 'module' }), { bases: modelBases() }),
    deviceLanes().models,
  );
  return { detect: (image) => pool.run(image), rest: pool.rest, close: pool.close };
}

const onPage = async () => (await loadHuman(modelBases())) as unknown as HumanLike;

/**
 * Face recognition in worker threads, so several photos are searched at once and the page stays smooth.
 * A browser that cannot do that searches on the page itself.
 */
export async function loadFaces(workers: () => Promise<HumanLike> = inWorkers, page: () => Promise<HumanLike> = onPage): Promise<HumanLike> {
  try { return await workers(); } catch { return page(); }
}

/**
 * Lazy in-browser face detection + embedding. If the models fail to load, or hang several times in a row, face recognition
 * is switched off for the rest of the run so sorting still finishes (faces just are not recognised). One slow photo only skips that photo.
 */
export function createFaceDetector(factory: () => Promise<HumanLike> = loadFaces, detectTimeoutMs = DETECT_TIMEOUT_MS): FaceDetector {
  let human: Promise<HumanLike> | null = null;
  let disabled = false;
  const strikes = createStrikes();
  return {
    isDisabled: () => disabled,
    issues: strikes.total,
    retry() { strikes.reset(); if (disabled) { disabled = false; void human?.then((h) => h.close?.(), () => {}); human = null; } },
    rest() { void human?.then((h) => h.rest?.(), () => {}); },
    warm() { if (!disabled) { human ??= factory(); human.catch(() => {}); } },
    async faces(image) {
      if (disabled) return [];
      try {
        human ??= factory();
        const h = await withTimeout(human, Math.max(LOAD_TIMEOUT_MS, detectTimeoutMs));
        if (h === TIMED_OUT) { disabled = true; return []; }
        const res = await withTimeout(h.detect(image), detectTimeoutMs);
        if (res === TIMED_OUT) { if (strikes.hit()) disabled = true; return []; }
        strikes.ok();
        return res.face
          .filter((f) => f.embedding && f.score >= MIN_FACE_SCORE && Math.min(f.size[0], f.size[1]) >= MIN_FACE_PX)
          .map((f) => ({ embedding: f.embedding as number[], box: f.box as Box }));
      } catch {
        disabled = true;
        return [];
      }
    },
  };
}
