import { LABELS, NOTHING_SPECIAL } from './labels';
import { TIMED_OUT, withTimeout } from './timeout';

export interface Described { label: string | null; /** Normalised fingerprint of the image, when the model can give one. */ embedding: number[] | null }
export interface ContentLabeler {
  label(image: ImageBitmap): Promise<string | null>;
  /** Like `label`, plus the image's fingerprint (used to recognise folders the person taught Mapjes). */
  describe?(image: ImageBitmap): Promise<Described>;
  /** True once labelling was switched off (model failed or hung). */
  isDisabled?(): boolean;
  /** Start loading the model already, e.g. while the person is still picking files. Never throws. */
  warm?(): void;
}

/** Every description handed to the model, in a fixed order: all labels' prompts, then the catch-alls. */
export const ALL_PROMPTS: string[] = [...LABELS.flatMap((l) => l.prompts), ...NOTHING_SPECIAL];

const MIN_PROB = 0.2; // the winner must hold at least this share of the probability...
const MIN_LEAD = 1.05; // ...and be clearly ahead of the runner-up

/**
 * Turn raw similarity logits (one per prompt in ALL_PROMPTS) into a folder label, or null when nothing stands out.
 * A label scores with its best prompt; the scores are turned into shares with a softmax.
 */
/** Labels ranked by their share of the probability (the catch-all shows up as null). */
export function rankLabels(logits: number[]): { label: string | null; prob: number }[] {
  if (logits.length !== ALL_PROMPTS.length) throw new Error(`expected ${ALL_PROMPTS.length} logits, got ${logits.length}`);
  let at = 0;
  const best = (n: number) => Math.max(...logits.slice(at, (at += n)));
  const scores = [...LABELS.map((l) => best(l.prompts.length)), best(NOTHING_SPECIAL.length)];
  const top = Math.max(...scores);
  const exps = scores.map((s) => Math.exp(s - top));
  const sum = exps.reduce((a, b) => a + b, 0);
  return exps.map((e, i) => ({ label: i < LABELS.length ? LABELS[i].nl : null, prob: e / sum })).sort((a, b) => b.prob - a.prob);
}

/** Turn raw similarity logits (one per prompt in ALL_PROMPTS) into a folder label, or null when nothing stands out. */
export function pickLabel(logits: number[]): string | null {
  const [first, second] = rankLabels(logits);
  if (!first.label || first.prob < MIN_PROB || first.prob < second.prob * MIN_LEAD) return null;
  const need = LABELS.find((l) => l.nl === first.label)?.minProb ?? 0;
  return first.prob >= need ? first.label : null;
}

/** Loads the model for the given prompts and returns a scorer: image in, one similarity logit per prompt out. */
export type Scored = number[] | { logits: number[]; embedding: number[] };
export type ClassifierFactory = (prompts: string[]) => Promise<(image: ImageBitmap) => Promise<Scored>>;

const MODEL = 'Xenova/clip-vit-base-patch32';

/**
 * Lazy-loaded in-browser CLIP. The descriptions are turned into vectors once, so each photo only costs one pass
 * through the image model, however many labels there are. Injectable so tests never download a model.
 */
export const clipFactory: ClassifierFactory = async (prompts) => {
  const { env, AutoTokenizer, AutoProcessor, CLIPTextModelWithProjection, CLIPVisionModelWithProjection, RawImage } =
    await import('@huggingface/transformers');
  // Run the model's heavy maths in onnxruntime's own worker, so the page keeps animating and responding.
  (env.backends.onnx as { wasm?: { proxy?: boolean } }).wasm!.proxy = true;
  const opts = { dtype: 'q8' } as never;
  const [tokenizer, processor, textModel, visionModel] = await Promise.all([
    AutoTokenizer.from_pretrained(MODEL), AutoProcessor.from_pretrained(MODEL),
    CLIPTextModelWithProjection.from_pretrained(MODEL, opts), CLIPVisionModelWithProjection.from_pretrained(MODEL, opts),
  ]);

  const normalise = (v: Float32Array) => { const n = Math.hypot(...v) || 1; return v.map((x) => x / n); };
  const texts: Float32Array[] = [];
  for (let i = 0; i < prompts.length; i += 32) {
    const inputs = (tokenizer as never as (t: string[], o: object) => object)(prompts.slice(i, i + 32), { padding: true, truncation: true });
    const out = (await (textModel as never as (i: object) => Promise<{ text_embeds: { data: Float32Array; dims: number[] } }>)(inputs)).text_embeds;
    const dim = out.dims[1];
    for (let r = 0; r < out.dims[0]; r++) texts.push(normalise(out.data.slice(r * dim, (r + 1) * dim)));
  }

  return async (image) => {
    const canvas = new OffscreenCanvas(image.width, image.height);
    canvas.getContext('2d')!.drawImage(image, 0, 0);
    const pixels = await (processor as never as (i: object) => Promise<object>)(RawImage.fromCanvas(canvas));
    const out = (await (visionModel as never as (i: object) => Promise<{ image_embeds: { data: Float32Array } }>)(pixels)).image_embeds;
    const v = normalise(out.data);
    const logits = texts.map((t) => { let dot = 0; for (let i = 0; i < v.length; i++) dot += v[i] * t[i]; return dot * 100; });
    return { logits, embedding: Array.from(v) };
  };
};

const LOAD_TIMEOUT_MS = 180_000; // first run downloads the model
const CLASSIFY_TIMEOUT_MS = 30_000;

/** If the model hangs or fails, labelling is switched off for the rest of the run (files land in Overig). */
export function createClipLabeler(factory: ClassifierFactory = clipFactory, classifyTimeoutMs = CLASSIFY_TIMEOUT_MS): ContentLabeler {
  let scorer: ReturnType<ClassifierFactory> | null = null;
  let disabled = false;
  return {
    isDisabled: () => disabled,
    warm() { if (!disabled) { scorer ??= factory(ALL_PROMPTS); scorer.catch(() => {}); } },
    async describe(image) {
      const none: Described = { label: null, embedding: null };
      if (disabled) return none;
      try {
        scorer ??= factory(ALL_PROMPTS);
        const score = await withTimeout(scorer, Math.max(LOAD_TIMEOUT_MS, classifyTimeoutMs));
        if (score === TIMED_OUT) { disabled = true; return none; }
        const out = await withTimeout(score(image), classifyTimeoutMs);
        if (out === TIMED_OUT) { disabled = true; return none; }
        const logits = Array.isArray(out) ? out : out.logits;
        return { label: pickLabel(logits), embedding: Array.isArray(out) ? null : out.embedding };
      } catch {
        disabled = true;
        return none;
      }
    },
    async label(image) { return (await this.describe!(image)).label; },
  };
}

/**
 * How alike two photos must be (cosine of their fingerprints) before Mapjes files one with the other automatically.
 * Measured on real photos: the same scene shot differently scores 0.7 to 0.9, unrelated photos stay below 0.55.
 * It finds photos of the same scene or event, not every photo of a kind.
 */
export const LEARNED_MATCH = 0.78;
/** Lower bar for *suggesting* look-alikes to the person, who then decides. */
export const LEARNED_SUGGEST = 0.68;

const cos = (a: number[], b: number[]) => { let d = 0; for (let i = 0; i < a.length; i++) d += a[i] * b[i]; return d; };

/** Closest similarity between a photo and any of a folder's examples (-1 when it has none). */
export function similarityTo(embedding: number[], examples: number[][]): number {
  let best = -1;
  for (const e of examples) best = Math.max(best, cos(embedding, e));
  return best;
}

/** The learned folder a photo clearly belongs to, or null. The best match wins. */
export function matchLearned(embedding: number[], cats: { name: string; examples: number[][] }[], threshold = LEARNED_MATCH): string | null {
  let best: { name: string; s: number } | null = null;
  for (const c of cats) {
    const s = similarityTo(embedding, c.examples);
    if (s >= threshold && (!best || s > best.s)) best = { name: c.name, s };
  }
  return best?.name ?? null;
}
