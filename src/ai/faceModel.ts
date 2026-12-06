import { TIMED_OUT, withTimeout } from './timeout';

export type Box = [number, number, number, number]; // x, y, width, height in image pixels
export interface DetectedFace { embedding: number[]; box: Box | null }
export interface FaceDetector {
  faces(image: ImageBitmap): Promise<DetectedFace[]>;
  /** True once recognition was switched off (model failed or hung). */
  isDisabled?(): boolean;
  /** Start loading the models already, e.g. while the person is still picking files. Never throws. */
  warm?(): void;
}

const MIN_FACE_PX = 48;
const MIN_FACE_SCORE = 0.6;
const MODEL_URL = 'https://vladmandic.github.io/human-models/models/'; // weights only; photos never leave the device
const LOAD_TIMEOUT_MS = 120_000; // first run downloads the models
const DETECT_TIMEOUT_MS = 30_000;

type HumanLike = Pick<import('@vladmandic/human').Human, 'detect'>;

async function loadHuman(): Promise<HumanLike> {
  const { Human } = await import('@vladmandic/human');
  const h = new Human({
    backend: 'webgl',
    modelBasePath: MODEL_URL,
    face: {
      enabled: true,
      detector: { rotation: false, maxDetected: 10 },
      mesh: { enabled: true }, iris: { enabled: false }, emotion: { enabled: false },
      description: { enabled: true },
    },
    body: { enabled: false }, hand: { enabled: false }, object: { enabled: false }, gesture: { enabled: false },
  });
  await h.load();
  return h;
}

/**
 * Lazy in-browser face detection + embedding. If the models fail to load or hang, face recognition is switched
 * off for the rest of the run so sorting still finishes (faces just are not recognised).
 */
export function createFaceDetector(factory: () => Promise<HumanLike> = loadHuman, detectTimeoutMs = DETECT_TIMEOUT_MS): FaceDetector {
  let human: Promise<HumanLike> | null = null;
  let disabled = false;
  return {
    isDisabled: () => disabled,
    warm() { if (!disabled) { human ??= factory(); human.catch(() => {}); } },
    async faces(image) {
      if (disabled) return [];
      try {
        human ??= factory();
        const h = await withTimeout(human, Math.max(LOAD_TIMEOUT_MS, detectTimeoutMs));
        if (h === TIMED_OUT) { disabled = true; return []; }
        const res = await withTimeout(h.detect(image), detectTimeoutMs);
        if (res === TIMED_OUT) { disabled = true; return []; }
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
