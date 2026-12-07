import { extractFrames, jpegFor, looksHeic, openImage } from '../media/frames';

/** Small preview images for the folder view. Made on demand, a few at a time, and kept until the next batch of files. */
const THUMB_WIDTH = 360;
const cache = new Map<string, Promise<string | null>>();
const urls: string[] = [];
let running = 0;
const queue: (() => void)[] = [];
const MAX_PARALLEL = 3;

async function slot<T>(work: () => Promise<T>): Promise<T> {
  if (running >= MAX_PARALLEL) await new Promise<void>((res) => queue.push(res));
  running++;
  try { return await work(); } finally { running--; queue.shift()?.(); }
}

async function toUrl(source: ImageBitmap): Promise<string | null> {
  const scale = Math.min(1, THUMB_WIDTH / Math.max(source.width, 1));
  const canvas = new OffscreenCanvas(Math.max(1, Math.round(source.width * scale)), Math.max(1, Math.round(source.height * scale)));
  canvas.getContext('2d')!.drawImage(source, 0, 0, canvas.width, canvas.height);
  const blob = await canvas.convertToBlob({ type: 'image/jpeg', quality: 0.72 });
  const url = URL.createObjectURL(blob);
  urls.push(url);
  return url;
}

async function make(file: File, kind: 'photo' | 'video'): Promise<string | null> {
  try {
    if (kind === 'video') {
      const [frame] = await extractFrames(file, 1);
      if (!frame) return null;
      try { return await toUrl(frame); } finally { frame.close(); }
    }
    const bitmap = await openImage(file, { resizeWidth: THUMB_WIDTH, resizeQuality: 'low' });
    try { return await toUrl(bitmap); } finally { bitmap.close(); }
  } catch {
    return null; // a file the browser (and the HEIC converter) cannot read: the folder view shows a placeholder
  }
}

/** A preview URL for the item, or null when the browser cannot show the file. */
export function thumbFor(id: string, file: File, kind: 'photo' | 'video'): Promise<string | null> {
  let p = cache.get(id);
  if (!p) { p = slot(() => make(file, kind)); cache.set(id, p); }
  return p;
}

/** Previews that are ready right now (so re-rendering a folder does not flash). */
const ready = new Map<string, string | null>();
export function thumbNow(id: string): string | null | undefined { return ready.get(id); }
export async function loadThumb(id: string, file: File, kind: 'photo' | 'video'): Promise<string | null> {
  const url = await thumbFor(id, file, kind);
  ready.set(id, url);
  return url;
}

/** A tiny one-off preview for the loading animation. The caller revokes the URL; null when the browser cannot decode the file. */
export async function tinyPreview(file: File, width = 120): Promise<string | null> {
  try {
    const bitmap = await openImage(file, { resizeWidth: width, resizeQuality: 'low' });
    try {
      const canvas = new OffscreenCanvas(bitmap.width, bitmap.height);
      canvas.getContext('2d')!.drawImage(bitmap, 0, 0);
      return URL.createObjectURL(await canvas.convertToBlob({ type: 'image/jpeg', quality: 0.7 }));
    } finally { bitmap.close(); }
  } catch { return null; }
}

/** A tiny preview as a data URL (it is stored in the history, so it must outlive the page). Null for videos and unreadable files. */
export async function tinyData(file: File, width = 96): Promise<string | null> {
  try {
    const bitmap = await openImage(file, { resizeWidth: width, resizeQuality: 'low' });
    try {
      const canvas = new OffscreenCanvas(bitmap.width, bitmap.height);
      canvas.getContext('2d')!.drawImage(bitmap, 0, 0);
      const blob = await canvas.convertToBlob({ type: 'image/jpeg', quality: 0.6 });
      return await new Promise<string>((res, rej) => { const r = new FileReader(); r.onload = () => res(String(r.result)); r.onerror = () => rej(r.error); r.readAsDataURL(blob); });
    } finally { bitmap.close(); }
  } catch { return null; }
}

export function clearThumbs() {
  urls.forEach((u) => URL.revokeObjectURL(u));
  urls.length = 0; cache.clear(); ready.clear();
}

/**
 * When the browser cannot show a HEIC photo itself, convert it and show that instead. `track` receives the new URL so it can
 * be freed later; `onFail` is called when the photo cannot be shown at all.
 */
export function heicFallback(img: HTMLImageElement, file: File, track: (url: string) => void, onFail?: () => void) {
  if (!looksHeic(file)) { if (onFail) img.addEventListener('error', onFail, { once: true }); return; }
  img.addEventListener('error', async () => {
    try {
      const url = URL.createObjectURL(await jpegFor(file));
      track(url);
      if (onFail) img.addEventListener('error', onFail, { once: true });
      img.src = url;
    } catch { onFail?.(); }
  }, { once: true });
}
