/// <reference lib="webworker" />
import { buildClipScorer } from './clipModel';

/** Hosts the CLIP model so its heavy maths never blocks the page. One request at a time, answered by id. */
let scorer: ReturnType<typeof buildClipScorer> | null = null;

self.onmessage = async (e: MessageEvent<{ id: number; type: 'init' | 'score'; prompts?: string[]; runtime?: string; image?: ImageBitmap }>) => {
  const { id, type } = e.data;
  try {
    if (type === 'init') { scorer = buildClipScorer(e.data.prompts!, e.data.runtime); await scorer; self.postMessage({ id, ok: true }); return; }
    const score = await scorer!;
    const out = await score(e.data.image!);
    e.data.image!.close();
    self.postMessage({ id, ok: true, out });
  } catch (err) {
    self.postMessage({ id, ok: false, error: String((err as Error)?.message ?? err) });
  }
};
