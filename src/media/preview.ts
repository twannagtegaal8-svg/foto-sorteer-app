import { openImage } from './frames';

/** A smaller JPEG of any photo the browser (or the HEIC converter) can read: quick to show and light to keep. */
export async function previewBlob(file: File, maxSide = 1600): Promise<Blob> {
  const bitmap = await openImage(file);
  try {
    const k = Math.min(1, maxSide / Math.max(bitmap.width, bitmap.height));
    const canvas = new OffscreenCanvas(Math.max(1, Math.round(bitmap.width * k)), Math.max(1, Math.round(bitmap.height * k)));
    canvas.getContext('2d')!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    return await canvas.convertToBlob({ type: 'image/jpeg', quality: 0.86 });
  } finally { bitmap.close(); }
}
