import { TIMED_OUT, withTimeout } from './timeout';

export interface ContentLabeler {
  label(image: ImageBitmap): Promise<string | null>;
  /** True once labelling was switched off (model failed or hung). */
  isDisabled?(): boolean;
}

export const LABELS = [
  { nl: 'Strand', prompt: 'a beach' },
  { nl: 'Eten', prompt: 'food on a plate' },
  { nl: 'Huisdier', prompt: 'a pet dog or cat' },
  { nl: 'Bergen', prompt: 'mountains' },
  { nl: 'Stad', prompt: 'a city street' },
  { nl: 'Feest', prompt: 'a party' },
  { nl: 'Zee en kust', prompt: 'a coastal town by the sea with boats' },
  { nl: 'Auto', prompt: 'a car' },
  { nl: 'Kamperen', prompt: 'a camping tent in a field' },
] as const;
const OTHER = 'something else';
const MIN_SCORE = 0.5;

type Scores = { label: string; score: number }[];
type Classifier = (image: ImageBitmap, labels: string[]) => Promise<Scores>;
export type ClassifierFactory = () => Promise<Classifier>;

/** Lazy-loaded in-browser CLIP. The factory is injectable so tests never download a model. */
const realFactory: ClassifierFactory = async () => {
  const { pipeline } = await import('@huggingface/transformers');
  const clf = await pipeline('zero-shot-image-classification', 'Xenova/clip-vit-base-patch32');
  return async (image, labels) => {
    const canvas = new OffscreenCanvas(image.width, image.height);
    canvas.getContext('2d')!.drawImage(image, 0, 0);
    return (await clf(canvas as never, labels)) as Scores;
  };
};

const LOAD_TIMEOUT_MS = 120_000; // first run downloads the model
const CLASSIFY_TIMEOUT_MS = 30_000;

/** If the model hangs or fails, labelling is switched off for the rest of the run (files land in Overig). */
export function createClipLabeler(factory: ClassifierFactory = realFactory, classifyTimeoutMs = CLASSIFY_TIMEOUT_MS): ContentLabeler {
  let classifier: Promise<Classifier> | null = null;
  let disabled = false;
  return {
    isDisabled: () => disabled,
    async label(image) {
      if (disabled) return null;
      try {
        classifier ??= factory();
        const c = await withTimeout(classifier, Math.max(LOAD_TIMEOUT_MS, classifyTimeoutMs));
        if (c === TIMED_OUT) { disabled = true; return null; }
        const scores = await withTimeout(c(image, [...LABELS.map((l) => l.prompt), OTHER]), classifyTimeoutMs);
        if (scores === TIMED_OUT) { disabled = true; return null; }
        const top = [...scores].sort((a, b) => b.score - a.score)[0];
        if (!top || top.score < MIN_SCORE) return null;
        return LABELS.find((l) => l.prompt === top.label)?.nl ?? null;
      } catch {
        disabled = true;
        return null;
      }
    },
  };
}
