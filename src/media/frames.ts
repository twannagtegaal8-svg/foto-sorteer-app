type Create = (file: Blob, opts?: ImageBitmapOptions) => Promise<ImageBitmap>;
const MAX_WIDTH = 1024;

const HEIC = /\.(heic|heif)$/i;
/** HEIC/HEIF is what iPhones make. Safari can show it, most other browsers cannot. */
export const looksHeic = (f: Blob & { name?: string }) => HEIC.test(f.name ?? '') || /^image\/(heic|heif)/i.test(f.type);

/**
 * Opens a picture as a bitmap. When the browser cannot read a HEIC file itself, a small converter is fetched (only then)
 * and does the job on this device, so iPhone photos also get a preview, a subject and faces on a PC.
 */
export async function openImage(file: Blob & { name?: string }, opts?: ImageBitmapOptions): Promise<ImageBitmap> {
  try {
    return await createImageBitmap(file, opts);
  } catch (e) {
    if (!looksHeic(file)) throw e;
    const { heicTo } = await import('heic-to/csp');
    return heicTo({ blob: file, type: 'bitmap', options: opts });
  }
}

/** A JPEG copy of a HEIC photo, for showing it large. */
export async function jpegFor(file: Blob): Promise<Blob> {
  const { heicTo } = await import('heic-to/csp');
  return heicTo({ blob: file, type: 'image/jpeg', quality: 0.88 });
}

/** Decode a photo, downscaled so big photos stay light. Returns null when it cannot be decoded at all. */
export async function decodeImage(file: File, create: Create = openImage): Promise<ImageBitmap | null> {
  try {
    const bitmap = await create(file, { resizeWidth: MAX_WIDTH, resizeQuality: 'medium' });
    return bitmap.width > MAX_WIDTH ? await shrink(bitmap) : bitmap;
  } catch {
    return null;
  }
}

/** Some browsers (Safari for one) ignore `resizeWidth` and hand back the full-size photo: scale it down here so a 12 MP photo does not stay in memory. */
async function shrink(big: ImageBitmap): Promise<ImageBitmap> {
  const scale = MAX_WIDTH / big.width;
  const canvas = new OffscreenCanvas(MAX_WIDTH, Math.max(1, Math.round(big.height * scale)));
  canvas.getContext('2d')!.drawImage(big, 0, 0, canvas.width, canvas.height);
  const small = await createImageBitmap(canvas);
  big.close();
  return small;
}

/** How long a video may take to open or to jump to a moment before it is given up on. */
const VIDEO_WAIT_MS = 15_000;

/**
 * Some browsers never load a video that is not on screen (iOS Safari holds back `preload` for one). Every such video would
 * cost the full wait, so after a few time-outs in a row the following videos only get a short wait, until one works again.
 */
const STALLS_BEFORE_SHORT_WAIT = 3;
const SHORT_WAIT_MS = 3_000;
let stalls = 0;
export const resetVideoStalls = () => { stalls = 0; };

/** Resolves when `wait` calls its callback; rejects after `ms` so a video that never answers cannot stall the whole batch. */
function within(ms: number, wait: (done: () => void, fail: () => void) => void): Promise<void> {
  return new Promise<void>((res, rej) => {
    const timer = setTimeout(() => rej(new Error('video time-out')), ms);
    wait(() => { clearTimeout(timer); res(); }, () => { clearTimeout(timer); rej(new Error('video')); });
  });
}

/**
 * Still frames evenly spread over a video; empty list when the video cannot be read. A video that stops answering gives
 * the frames that were ready by then (or none) instead of holding up the batch.
 */
export async function extractFrames(file: File, count = 3, waitMs = VIDEO_WAIT_MS): Promise<ImageBitmap[]> {
  if (stalls >= STALLS_BEFORE_SHORT_WAIT) waitMs = Math.min(waitMs, SHORT_WAIT_MS);
  const url = URL.createObjectURL(file);
  const video = document.createElement('video');
  video.muted = true; video.playsInline = true; video.preload = 'auto'; video.src = url;
  const frames: ImageBitmap[] = [];
  try {
    await within(waitMs, (done, fail) => { video.onloadeddata = done; video.onerror = fail; });
    const scale = Math.min(1, MAX_WIDTH / (video.videoWidth || MAX_WIDTH));
    const canvas = new OffscreenCanvas(Math.round(video.videoWidth * scale), Math.round(video.videoHeight * scale));
    const ctx = canvas.getContext('2d')!;
    for (let i = 0; i < count; i++) {
      video.currentTime = (video.duration * (i + 1)) / (count + 1);
      await within(waitMs, (done) => { video.onseeked = done; });
      ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
      frames.push(await createImageBitmap(canvas));
    }
    stalls = 0;
    return frames;
  } catch (e) {
    if (!frames.length && e instanceof Error && e.message === 'video time-out') stalls++;
    return frames; // what was ready: nothing when the video never opened
  } finally {
    video.onloadeddata = video.onerror = video.onseeked = null;
    URL.revokeObjectURL(url);
    video.removeAttribute('src');
  }
}

/**
 * Sharp face crop taken from the full-size original. `analysedWidth` is the width the face box was measured at
 * (the photo is analysed downscaled), so the box is scaled back up to the original's pixels.
 */
export async function cropFromOriginal(file: File, box: number[], analysedWidth: number, size = 200): Promise<string | null> {
  try {
    const full = await openImage(file);
    try {
      const k = full.width / analysedWidth;
      return await cropFace(full, box.map((v) => v * k), size);
    } finally {
      full.close();
    }
  } catch {
    return null;
  }
}

/** Square face crop (with some margin) as a small JPEG data URL for the "who is this?" cards. */
export async function cropFace(image: ImageBitmap, box: number[], size = 112): Promise<string | null> {
  try {
    const [x, y, w, h] = box;
    const side = Math.max(w, h) * 1.5;
    const sx = Math.max(0, x + w / 2 - side / 2), sy = Math.max(0, y + h / 2 - side / 2);
    const s = Math.min(side, image.width - sx, image.height - sy);
    const canvas = new OffscreenCanvas(size, size);
    canvas.getContext('2d')!.drawImage(image, sx, sy, s, s, 0, 0, size, size);
    const blob = await canvas.convertToBlob({ type: 'image/jpeg', quality: 0.8 });
    return await new Promise<string>((res, rej) => {
      const r = new FileReader();
      r.onload = () => res(String(r.result)); r.onerror = () => rej(r.error);
      r.readAsDataURL(blob);
    });
  } catch {
    return null;
  }
}
