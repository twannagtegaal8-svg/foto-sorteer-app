type Create = (file: Blob, opts?: ImageBitmapOptions) => Promise<ImageBitmap>;
const MAX_WIDTH = 1024;

/** Decode a photo, downscaled so big photos stay light. Returns null when the browser cannot decode it (e.g. HEIC). */
export async function decodeImage(file: File, create: Create = (f, o) => createImageBitmap(f, o)): Promise<ImageBitmap | null> {
  try {
    return await create(file, { resizeWidth: MAX_WIDTH, resizeQuality: 'medium' });
  } catch {
    return null;
  }
}

/** Still frames evenly spread over a video; empty list when the video cannot be read. */
export async function extractFrames(file: File, count = 3): Promise<ImageBitmap[]> {
  const url = URL.createObjectURL(file);
  const video = document.createElement('video');
  video.muted = true; video.preload = 'auto'; video.src = url;
  try {
    await new Promise<void>((res, rej) => { video.onloadeddata = () => res(); video.onerror = () => rej(new Error('video')); });
    const frames: ImageBitmap[] = [];
    const scale = Math.min(1, MAX_WIDTH / (video.videoWidth || MAX_WIDTH));
    const canvas = new OffscreenCanvas(Math.round(video.videoWidth * scale), Math.round(video.videoHeight * scale));
    const ctx = canvas.getContext('2d')!;
    for (let i = 0; i < count; i++) {
      video.currentTime = (video.duration * (i + 1)) / (count + 1);
      await new Promise<void>((res) => { video.onseeked = () => res(); });
      ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
      frames.push(await createImageBitmap(canvas));
    }
    return frames;
  } catch {
    return [];
  } finally {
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
    const full = await createImageBitmap(file);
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
