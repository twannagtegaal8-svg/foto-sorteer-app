import { createPool, deviceLanes, workerHand, type Pool } from '../ai/pool';

/**
 * Turning iPhone photos (HEIC) into pictures this browser can use. Converting a big one takes most of a second, so several
 * converter workers run side by side; a browser that cannot do that converts one at a time from the page.
 */
export interface HeicJob { blob: Blob; options?: ImageBitmapOptions }
export type HeicOut = ImageBitmap | { failed: string };

/** After this long without a HEIC photo the extra converters give their memory back. */
const IDLE_MS = 20_000;

const inPage = async ({ blob, options }: HeicJob): Promise<ImageBitmap> => {
  const { heicTo } = await import('heic-to/csp');
  return heicTo({ blob, type: 'bitmap', options });
};

const inWorkers = async (): Promise<Pool<HeicJob, HeicOut>> => {
  if (typeof Worker === 'undefined') throw new Error('no worker');
  return createPool(
    () => workerHand<HeicJob, HeicOut>(new Worker(new URL('./heicWorker.ts', import.meta.url), { type: 'module' }), {}),
    deviceLanes().models,
  );
};

export function createHeicDecoder(
  make: () => Promise<Pool<HeicJob, HeicOut>> = inWorkers, direct: (job: HeicJob) => Promise<ImageBitmap> = inPage, idleMs = IDLE_MS,
) {
  let pool: Promise<Pool<HeicJob, HeicOut> | null> | null = null;
  let busy = 0;
  let idle: ReturnType<typeof setTimeout> | undefined;
  return async function decode(blob: Blob, options?: ImageBitmapOptions): Promise<ImageBitmap> {
    const mine = (pool ??= make().catch(() => null));
    const workers = await mine;
    const job = { blob, options };
    if (!workers) return direct(job);
    busy++; clearTimeout(idle);
    try {
      let out: HeicOut;
      try {
        out = await workers.run(job);
      } catch {
        // The converter itself broke down: a fresh one comes with the next photo.
        if (pool === mine) { pool = null; workers.close(); }
        return await direct(job);
      }
      // The worker could not do this file; the page gets one try, so a worker-only problem never loses a photo.
      return 'failed' in out ? await direct(job) : out;
    } finally {
      if (--busy === 0) idle = setTimeout(() => workers.rest(), idleMs);
    }
  };
}

export const decodeHeic = createHeicDecoder();
