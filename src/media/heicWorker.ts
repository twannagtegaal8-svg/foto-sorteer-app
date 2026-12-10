/// <reference lib="webworker" />
import type { HeicJob } from './heic';

/** One HEIC converter in its own thread; several of these convert iPhone photos side by side. */
self.onmessage = async (e: MessageEvent<{ id: number; type: 'init' | 'run'; image?: HeicJob }>) => {
  const { id, type, image } = e.data;
  if (type === 'init') {
    // The converter starts a helper thread of its own; a browser that cannot do that from here converts on the page.
    self.postMessage(typeof Worker === 'undefined' ? { id, ok: false, error: 'no nested worker' } : { id, ok: true });
    return;
  }
  try {
    const { heicTo } = await import('heic-to/csp');
    const out = await heicTo({ blob: image!.blob, type: 'bitmap', options: image!.options });
    self.postMessage({ id, ok: true, out }, [out]);
  } catch (err) {
    // A file that cannot be read is an answer, not a broken converter.
    self.postMessage({ id, ok: true, out: { failed: String((err as Error)?.message ?? err) } });
  }
};
