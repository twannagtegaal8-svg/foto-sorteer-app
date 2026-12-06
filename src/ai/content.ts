export interface ContentLabeler { label(image: ImageBitmap): Promise<string | null> }

export const LABELS = [
  { nl: 'Strand', prompt: 'a beach' },
  { nl: 'Eten', prompt: 'food on a plate' },
  { nl: 'Huisdier', prompt: 'a pet dog or cat' },
  { nl: 'Bergen', prompt: 'mountains' },
  { nl: 'Stad', prompt: 'a city street' },
  { nl: 'Feest', prompt: 'a party' },
] as const;
const OTHER = 'something else';
const MIN_SCORE = 0.6;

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

export function createClipLabeler(factory: ClassifierFactory = realFactory): ContentLabeler {
  let classifier: Promise<Classifier> | null = null;
  return {
    async label(image) {
      try {
        classifier ??= factory();
        const scores = await (await classifier)(image, [...LABELS.map((l) => l.prompt), OTHER]);
        const top = [...scores].sort((a, b) => b.score - a.score)[0];
        if (!top || top.score < MIN_SCORE) return null;
        return LABELS.find((l) => l.prompt === top.label)?.nl ?? null;
      } catch {
        classifier = null; // allow a retry on the next image
        return null;
      }
    },
  };
}
