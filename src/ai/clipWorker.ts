/// <reference lib="webworker" />
import { buildClipScorer } from './clipModel';

/** Hosts the CLIP model so its heavy maths never blocks the page. One request at a time, answered by id. */
let model: ReturnType<typeof buildClipScorer> | null = null;

self.onmessage = async (e: MessageEvent<{ id: number; type: 'init' | 'run'; prompts?: string[]; runtime?: string; texts?: Float32Array[]; image?: ImageBitmap }>) => {
  const { id, type } = e.data;
  try {
    if (type === 'init') {
      model = buildClipScorer(e.data.prompts!, e.data.runtime, e.data.texts);
      self.postMessage({ id, ok: true, out: (await model).texts });
      return;
    }
    const out = await (await model!).score(e.data.image!);
    e.data.image!.close();
    self.postMessage({ id, ok: true, out });
  } catch (err) {
    self.postMessage({ id, ok: false, error: String((err as Error)?.message ?? err) });
  }
};
