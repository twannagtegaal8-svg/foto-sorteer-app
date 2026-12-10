import { LABELS, NOTHING_SPECIAL } from './labels';
import { createPool, deviceLanes, workerHand } from './pool';
import { TIMED_OUT, createStrikes, withTimeout } from './timeout';

export interface Described { label: string | null; /** Normalised fingerprint of the image, when the model can give one. */ embedding: number[] | null }
export interface ContentLabeler {
  label(image: ImageBitmap): Promise<string | null>;
  /** Like `label`, plus the image's fingerprint (used to recognise folders the person taught Mapjesmaker). */
  describe?(image: ImageBitmap): Promise<Described>;
  /** True once labelling was switched off (model failed, or hung several times in a row). */
  isDisabled?(): boolean;
  /** How many photos so far came back empty because the model was too slow; a result made during such a hiccup must not be kept. */
  issues?(): number;
  /** Start loading the model already, e.g. while the person is still picking files. Never throws. */
  warm?(): void;
  /** Try again after an earlier failure or time-out (called when a new batch starts). */
  retry?(): void;
  /** A batch is done: give back the memory of the extra copies of the model. */
  rest?(): void;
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
export type Scorer = ((image: ImageBitmap) => Promise<Scored>) & { rest?(): void; close?(): void };
export type ClassifierFactory = (prompts: string[]) => Promise<Scorer>;

/**
 * Lazy-loaded in-browser CLIP. It runs in worker threads of its own, so the page keeps animating and responding while
 * photos are being looked at, and a strong computer looks at several at once. Injectable so tests never download a model.
 */
/** Where our own copy of the onnx runtime lives (public/ort), as an absolute address a worker can use. */
const runtimeBase = () => new URL('ort/', document.baseURI).href;
/** Measured with 100 large photos: a third copy of this model costs about 2 GB of memory and does not make sorting any faster. */
const MAX_COPIES = 2;

export const clipFactory: ClassifierFactory = async (prompts) => {
  if (typeof Worker === 'undefined') return (await (await import('./clipModel')).buildClipScorer(prompts, runtimeBase())).score;
  let texts: unknown;
  const pool = await createPool(async () => {
    const worker = new Worker(new URL('./clipWorker.ts', import.meta.url), { type: 'module' });
    const hand = await workerHand<ImageBitmap, Scored>(worker, { prompts, runtime: runtimeBase(), texts });
    texts ??= hand.ready;
    return hand;
  }, Math.min(MAX_COPIES, deviceLanes().models));
  return Object.assign((image: ImageBitmap) => pool.run(image), { rest: pool.rest, close: pool.close });
};

const LOAD_TIMEOUT_MS = 600_000; // first run downloads the model (about 100 MB: a slow phone connection needs time)
const CLASSIFY_TIMEOUT_MS = 30_000;

/** If the model fails to load, or hangs several times in a row, labelling is switched off for the rest of the run (files land in Overig). One slow photo only skips that photo. */
export function createClipLabeler(factory: ClassifierFactory = clipFactory, classifyTimeoutMs = CLASSIFY_TIMEOUT_MS): ContentLabeler {
  let scorer: ReturnType<ClassifierFactory> | null = null;
  let disabled = false;
  const strikes = createStrikes();
  return {
    isDisabled: () => disabled,
    issues: strikes.total,
    retry() { strikes.reset(); if (disabled) { disabled = false; void scorer?.then((s) => s.close?.(), () => {}); scorer = null; } },
    rest() { void scorer?.then((s) => s.rest?.(), () => {}); },
    warm() { if (!disabled) { scorer ??= factory(ALL_PROMPTS); scorer.catch(() => {}); } },
    async describe(image) {
      const none: Described = { label: null, embedding: null };
      if (disabled) return none;
      try {
        scorer ??= factory(ALL_PROMPTS);
        const score = await withTimeout(scorer, Math.max(LOAD_TIMEOUT_MS, classifyTimeoutMs));
        if (score === TIMED_OUT) { disabled = true; return none; }
        const out = await withTimeout(score(image), classifyTimeoutMs);
        if (out === TIMED_OUT) { if (strikes.hit()) disabled = true; return none; }
        strikes.ok();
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
 * How alike two photos must be (cosine of their fingerprints) before Mapjesmaker files one with the other automatically.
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
