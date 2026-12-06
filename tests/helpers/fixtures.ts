// @ts-expect-error piexifjs has no types
import piexif from 'piexifjs';

// 1x1 jpeg
const TINY_JPEG =
  'data:image/jpeg;base64,/9j/4AAQSkZJRgABAQEASABIAAD/2wBDAP//////////////////////////////////////////////////////////////////////////////////////wgALCAABAAEBAREA/8QAFBABAAAAAAAAAAAAAAAAAAAAAP/aAAgBAQABPxA=';

function bytesFromDataUrl(url: string): Uint8Array {
  const bin = atob(url.split(',')[1]);
  return Uint8Array.from(bin, (c) => c.charCodeAt(0));
}

export function plainJpeg(): File {
  return new File([bytesFromDataUrl(TINY_JPEG) as BlobPart], 'plain.jpg', { type: 'image/jpeg' });
}

export function jpegWithExif(opts: { date: string; lat: number; lon: number }): File {
  const toDms = (v: number): [[number, number], [number, number], [number, number]] => {
    const a = Math.abs(v), d = Math.floor(a), m = Math.floor((a - d) * 60);
    const s = Math.round(((a - d) * 60 - m) * 60 * 100);
    return [[d, 1], [m, 1], [s, 100]];
  };
  const exif = {
    '0th': {},
    Exif: { [piexif.ExifIFD.DateTimeOriginal]: opts.date },
    GPS: {
      [piexif.GPSIFD.GPSLatitudeRef]: opts.lat >= 0 ? 'N' : 'S',
      [piexif.GPSIFD.GPSLatitude]: toDms(opts.lat),
      [piexif.GPSIFD.GPSLongitudeRef]: opts.lon >= 0 ? 'E' : 'W',
      [piexif.GPSIFD.GPSLongitude]: toDms(opts.lon),
    },
  };
  const out = piexif.insert(piexif.dump(exif), TINY_JPEG) as string;
  return new File([bytesFromDataUrl(out) as BlobPart], 'exif.jpg', { type: 'image/jpeg' });
}

function atom(type: string, ...payload: Uint8Array[]): Uint8Array {
  const len = payload.reduce((n, p) => n + p.length, 0);
  const out = new Uint8Array(8 + len);
  const dv = new DataView(out.buffer);
  dv.setUint32(0, 8 + len);
  for (let i = 0; i < 4; i++) out[4 + i] = type.charCodeAt(i) & 0xff;
  let o = 8;
  for (const p of payload) { out.set(p, o); o += p.length; }
  return out;
}

/** mp4 with optional creation date (unix seconds) and ISO6709 location string. */
export function mp4(opts: { createdUnix?: number; iso6709?: string; moovAtEnd?: boolean }): File {
  const mvhdBody = new Uint8Array(100);
  const dv = new DataView(mvhdBody.buffer);
  dv.setUint32(4, opts.createdUnix ? opts.createdUnix + 2082844800 : 0);
  dv.setUint32(12, 1000);
  const children: Uint8Array[] = [atom('mvhd', mvhdBody)];
  if (opts.iso6709) {
    const text = new TextEncoder().encode(opts.iso6709);
    const head = new Uint8Array(4);
    new DataView(head.buffer).setUint16(0, text.length);
    const xyz = new Uint8Array([0xa9, 0x78, 0x79, 0x7a]);
    const a = atom('xxxx', head, text);
    a.set(xyz, 4);
    children.push(atom('udta', a));
  }
  const moov = atom('moov', ...children);
  const ftyp = atom('ftyp', new TextEncoder().encode('isom\0\0\0\0isom'));
  const mdat = atom('mdat', new Uint8Array(2048));
  const parts = opts.moovAtEnd ? [ftyp, mdat, moov] : [ftyp, moov, mdat];
  return new File(parts as BlobPart[], 'v.mp4', { type: 'video/mp4' });
}
