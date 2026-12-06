import { readVideoMetadata } from '../../src/metadata/video';
import { mp4 } from '../helpers/fixtures';

const t = Date.UTC(2024, 7, 3, 12, 0, 0) / 1000;

test('video met mvhd en ©xyz geeft datum en GPS', async () => {
  const m = await readVideoMetadata(mp4({ createdUnix: t, iso6709: '+41.3851+002.1734/' }));
  expect(m.takenAt?.toISOString()).toBe('2024-08-03T12:00:00.000Z');
  expect(m.gps).toEqual({ lat: 41.3851, lon: 2.1734 });
});
test('moov aan het eind van het bestand wordt ook gevonden', async () => {
  const m = await readVideoMetadata(mp4({ createdUnix: t, iso6709: '-33.8688+151.2093/', moovAtEnd: true }));
  expect(m.gps).toEqual({ lat: -33.8688, lon: 151.2093 });
});
test('video zonder metadata geeft null/null', async () => {
  expect(await readVideoMetadata(mp4({}))).toEqual({ takenAt: null, gps: null });
});
test('corrupt bestand geeft null/null', async () => {
  expect(await readVideoMetadata(new File([new Uint8Array([9, 9])], 'x.mp4'))).toEqual({ takenAt: null, gps: null });
});
