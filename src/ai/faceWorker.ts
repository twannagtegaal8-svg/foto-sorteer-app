/// <reference lib="webworker" />
import { loadHuman } from './faceModel';

/** Hosts the face models, so searching a photo for faces never blocks the page and several can run side by side. */
let human: Awaited<ReturnType<typeof loadHuman>> | null = null;

const search = async (image: ImageBitmap) => {
  const res = await human!.detect(image);
  // The library reports trouble instead of throwing; passed on so it is never mistaken for "nobody on this photo".
  if (res.error) throw new Error(res.error);
  return { face: res.face.map((f) => ({ embedding: f.embedding, box: f.box, size: f.size, score: f.score })) };
};

self.onmessage = async (e: MessageEvent<{ id: number; type: 'init' | 'run'; bases?: string[]; image?: ImageBitmap }>) => {
  const { id, type } = e.data;
  try {
    if (type === 'init') {
      human = await loadHuman(e.data.bases!);
      // Without working graphics in a worker the library would fall back to something far slower: then the page does it itself.
      if (human.tf.getBackend() !== 'webgl') throw new Error('no webgl in worker');
      const probe = await createImageBitmap(new ImageData(64, 64));
      await search(probe);
      probe.close();
      self.postMessage({ id, ok: true });
      return;
    }
    const out = await search(e.data.image!);
    e.data.image!.close();
    self.postMessage({ id, ok: true, out });
  } catch (err) {
    self.postMessage({ id, ok: false, error: String((err as Error)?.message ?? err) });
  }
};
