import { readPhotoMetadata } from '../../src/metadata/photo';
import { jpegWithExif, plainJpeg } from '../helpers/fixtures';

test('foto met EXIF geeft datum en GPS', async () => {
  const f = jpegWithExif({ date: '2025:07:14 10:30:00', lat: 41.3851, lon: 2.1734 });
  const m = await readPhotoMetadata(f);
  expect(m.takenAt?.getFullYear()).toBe(2025);
  expect(m.takenAt?.getMonth()).toBe(6);
  expect(m.takenAt?.getDate()).toBe(14);
  expect(m.gps!.lat).toBeCloseTo(41.3851, 2);
  expect(m.gps!.lon).toBeCloseTo(2.1734, 2);
});
test('foto zonder EXIF geeft null/null', async () => {
  expect(await readPhotoMetadata(plainJpeg())).toEqual({ takenAt: null, gps: null });
});
test('corrupt bestand geeft null/null', async () => {
  const f = new File([new Uint8Array([1, 2, 3])], 'x.jpg');
  expect(await readPhotoMetadata(f)).toEqual({ takenAt: null, gps: null });
});
