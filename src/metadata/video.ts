import type { Meta } from './photo';

const MAC_EPOCH_OFFSET = 2082844800; // seconds between 1904 and 1970
const MAX_MOOV = 64 * 1024 * 1024;
const ISO6709 = /([+-]\d{1,2}\.\d{2,})([+-]\d{1,3}\.\d{2,})(?:[+-]\d+(?:\.\d+)?)?\//;

async function readBytes(file: File, start: number, end: number): Promise<Uint8Array> {
  return new Uint8Array(await file.slice(start, end).arrayBuffer());
}

/** Walk top-level atoms using small header reads; returns the moov atom body or null. */
async function findMoov(file: File): Promise<Uint8Array | null> {
  let offset = 0;
  while (offset + 8 <= file.size) {
    const head = await readBytes(file, offset, Math.min(offset + 16, file.size));
    const dv = new DataView(head.buffer);
    let size = dv.getUint32(0);
    const type = String.fromCharCode(head[4], head[5], head[6], head[7]);
    let headerLen = 8;
    if (size === 1 && head.length >= 16) { size = Number(dv.getBigUint64(8)); headerLen = 16; }
    else if (size === 0) size = file.size - offset;
    if (size < headerLen) return null;
    if (type === 'moov') {
      if (size > MAX_MOOV) return null;
      return readBytes(file, offset + headerLen, offset + size);
    }
    offset += size;
  }
  return null;
}

function findMvhdDate(moov: Uint8Array): Date | null {
  const dv = new DataView(moov.buffer, moov.byteOffset, moov.byteLength);
  let o = 0;
  while (o + 8 <= moov.length) {
    const size = dv.getUint32(o);
    const type = String.fromCharCode(moov[o + 4], moov[o + 5], moov[o + 6], moov[o + 7]);
    if (size < 8) return null;
    if (type === 'mvhd') {
      const version = moov[o + 8];
      const secs = version === 1 ? Number(dv.getBigUint64(o + 12)) : dv.getUint32(o + 12);
      if (!secs) return null;
      const d = new Date((secs - MAC_EPOCH_OFFSET) * 1000);
      return isNaN(d.getTime()) ? null : d;
    }
    o += size;
  }
  return null;
}

export async function readVideoMetadata(file: File): Promise<Meta> {
  try {
    const moov = await findMoov(file);
    if (!moov) return { takenAt: null, gps: null };
    const takenAt = findMvhdDate(moov);
    // Location lives in ©xyz (Android/most cameras) or Apple's quicktime keys; both hold an ISO 6709 string.
    const text = new TextDecoder('latin1').decode(moov);
    const m = ISO6709.exec(text);
    const gps = m ? { lat: parseFloat(m[1]), lon: parseFloat(m[2]) } : null;
    return { takenAt, gps };
  } catch {
    return { takenAt: null, gps: null };
  }
}
