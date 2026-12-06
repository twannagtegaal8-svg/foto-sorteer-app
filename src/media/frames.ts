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
