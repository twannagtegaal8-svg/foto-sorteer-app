import exifr from 'exifr';
import type { Gps } from '../types';

/** `camera` is only set when the file says which camera made it: screenshots and downloaded images have none. */
export interface Meta { takenAt: Date | null; gps: Gps | null; camera?: true }

export async function readPhotoMetadata(file: File): Promise<Meta> {
  try {
    // EXIF sits at the start of the file; reading a slice keeps memory flat for huge photos.
    const buf = await file.slice(0, 512 * 1024).arrayBuffer();
    const data = await exifr.parse(buf, { pick: ['DateTimeOriginal', 'CreateDate', 'Make', 'Model'] });
    const d = data?.DateTimeOriginal ?? data?.CreateDate;
    const takenAt = d instanceof Date && !isNaN(d.getTime()) ? d : null;
    const g = await exifr.gps(buf);
    const gps = g && typeof g.latitude === 'number' && typeof g.longitude === 'number'
      ? { lat: g.latitude, lon: g.longitude } : null;
    return { takenAt, gps, ...(data?.Make || data?.Model ? { camera: true as const } : {}) };
  } catch {
    return { takenAt: null, gps: null };
  }
}
