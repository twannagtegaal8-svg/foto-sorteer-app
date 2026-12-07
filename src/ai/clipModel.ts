import type { Scored } from './content';

const MODEL = 'Xenova/clip-vit-base-patch32';

/** Loads CLIP in whatever thread this runs in. The descriptions are turned into vectors once, so each photo only costs one pass. */
/** Point the onnx runtime at our own copy (public/ort) instead of the CDN it would use by default. */
export function useLocalRuntime(env: { backends: { onnx: { wasm?: { wasmPaths?: unknown } } } }, base: string) {
  const w = env.backends.onnx.wasm;
  const cur = w?.wasmPaths as { mjs?: string; wasm?: string } | undefined;
  if (!w || !cur || typeof cur !== 'object' || !cur.mjs || !cur.wasm) return;
  const file = (u: string) => u.slice(u.lastIndexOf('/') + 1);
  w.wasmPaths = { mjs: base + file(cur.mjs), wasm: base + file(cur.wasm) };
}

export async function buildClipScorer(prompts: string[], runtimeBase?: string): Promise<(image: ImageBitmap) => Promise<Scored>> {
  const { AutoTokenizer, AutoProcessor, CLIPTextModelWithProjection, CLIPVisionModelWithProjection, RawImage, env } =
    await import('@huggingface/transformers');
  if (runtimeBase) useLocalRuntime(env as never, runtimeBase);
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

  return async (image: ImageBitmap) => {
    const canvas = new OffscreenCanvas(image.width, image.height);
    canvas.getContext('2d')!.drawImage(image, 0, 0);
    const pixels = await (processor as never as (i: object) => Promise<object>)(RawImage.fromCanvas(canvas));
    const out = (await (visionModel as never as (i: object) => Promise<{ image_embeds: { data: Float32Array } }>)(pixels)).image_embeds;
    const v = normalise(out.data);
    const logits = texts.map((t) => { let dot = 0; for (let i = 0; i < v.length; i++) dot += v[i] * t[i]; return dot * 100; });
    return { logits, embedding: Array.from(v) };
  };
}
