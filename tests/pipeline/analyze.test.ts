import 'fake-indexeddb/auto';
import { analyzeAll, buildPlanInputs } from '../../src/pipeline/analyze';
import { MemoryStore } from '../../src/people/memory';
import type { ContentLabeler } from '../../src/ai/content';
import type { FaceDetector } from '../../src/ai/faceModel';
import { jpegWithExif, plainJpeg } from '../helpers/fixtures';

const bmp = { close() {} } as unknown as ImageBitmap;
const labeler: ContentLabeler = { label: async () => 'Strand' };
const noFaces: FaceDetector = { embeddings: async () => [] };
const mem = () => new MemoryStore(`t-${Math.random()}`);
const file = (name: string, type = 'image/jpeg') => new File([plainJpeg()], name, { type });

test('verwerkt 100 bestanden in batches en meldt voortgang tot 100/100', async () => {
  const files = Array.from({ length: 100 }, (_, i) => file(`f${i}.jpg`));
  const calls: number[] = [];
  const r = await analyzeAll(files, { labeler, faces: noFaces, memory: mem(), decode: async () => bmp }, {
    batchSize: 25, onProgress: (d) => calls.push(d),
  });
  expect(r.items).toHaveLength(100);
  expect(calls.at(-1)).toBe(100);
  expect(calls.length).toBeGreaterThanOrEqual(4);
});

test('abort halverwege gooit AbortError', async () => {
  const ctrl = new AbortController();
  const files = Array.from({ length: 50 }, (_, i) => file(`f${i}.jpg`));
  await expect(analyzeAll(files, { labeler, faces: noFaces, memory: mem(), decode: async () => bmp }, {
    batchSize: 10, signal: ctrl.signal, onProgress: (d) => { if (d >= 20) ctrl.abort(); },
  })).rejects.toMatchObject({ name: 'AbortError' });
});

test('niet-decodeerbare foto komt toch in het resultaat met contentLabel null', async () => {
  const r = await analyzeAll([file('a.heic', 'image/heic')], { labeler, faces: noFaces, memory: mem(), decode: async () => null }, {});
  expect(r.items).toHaveLength(1);
  expect(r.contentLabels.get(r.items[0].id)).toBeNull();
});

test('bestand zonder gezicht geeft geen faceGroup; onbekende bestandstypen worden overgeslagen', async () => {
  const r = await analyzeAll([file('a.jpg'), new File(['x'], 'notes.txt', { type: 'text/plain' })],
    { labeler, faces: noFaces, memory: mem(), decode: async () => bmp }, {});
  expect(r.faceGroups).toEqual([]);
  expect(r.items).toHaveLength(1);
});

test('bekend gezicht geeft faceGroup met known gevuld, onbekend met null', async () => {
  const memory = mem();
  await memory.save({ id: 'mama', embedding: [1, 0, 0], relation: 'familie' });
  const faces: FaceDetector = { embeddings: async () => [[0.99, 0.05, 0], [0, 1, 0]] };
  const r = await analyzeAll([file('a.jpg')], { labeler, faces, memory, decode: async () => bmp }, {});
  expect(r.faceGroups).toHaveLength(2);
  expect(r.faceGroups.find((g) => g.known)?.known?.id).toBe('mama');
  expect(r.faceGroups.find((g) => !g.known)).toBeTruthy();
});

test('datum valt terug op bestandsdatum; EXIF wint', async () => {
  const withExif = jpegWithExif({ date: '2020:02:03 04:05:06', lat: 10, lon: 10 });
  const plain = new File([plainJpeg()], 'p.jpg', { type: 'image/jpeg', lastModified: Date.UTC(2019, 5, 15) });
  const r = await analyzeAll([withExif, plain], { labeler, faces: noFaces, memory: mem(), decode: async () => bmp }, {});
  expect(r.items[0].takenAt?.getFullYear()).toBe(2020);
  expect(r.items[1].takenAt?.getFullYear()).toBe(2019);
});

test('buildPlanInputs: familie wint van nee, onbeantwoorde groepen tellen niet', async () => {
  const faces: FaceDetector = { embeddings: async () => [[1, 0, 0], [0, 1, 0], [0, 0, 1]] };
  const r = await analyzeAll([file('a.jpg')], { labeler, faces, memory: mem(), decode: async () => bmp }, {});
  const [a, b] = r.faceGroups;
  const inputs = buildPlanInputs(r, [
    { id: 'x', embedding: a.embedding, relation: 'nee' },
    { id: 'y', embedding: b.embedding, relation: 'familie' },
  ]);
  expect(inputs[0].relation).toBe('familie');
  expect(inputs[0].contentLabel).toBe('Strand');
  const none = buildPlanInputs(r, []);
  expect(none[0].relation).toBeNull();
});
