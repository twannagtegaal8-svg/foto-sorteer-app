import 'fake-indexeddb/auto';
import { analyzeAll, buildPlanInputs } from '../../src/pipeline/analyze';
import { MemoryStore } from '../../src/people/memory';
import type { ContentLabeler } from '../../src/ai/content';
import type { FaceDetector } from '../../src/ai/faceModel';
import { jpegWithExif, plainJpeg } from '../helpers/fixtures';

/** Real face descriptors have a length of about 12; scale the small test vectors to match. */
const E = (v: number[]) => v.map((x) => x * 12);
const bmp = { close() {} } as unknown as ImageBitmap;
const labeler: ContentLabeler = { label: async () => 'Strand' };
const noFaces: FaceDetector = { faces: async () => [] };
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
  await memory.save({ id: 'mama', embedding: E([1, 0, 0]), relation: 'familie' });
  const faces: FaceDetector = {
    faces: async () => [{ embedding: E([0.99, 0.05, 0]), box: [0, 0, 100, 100] }, { embedding: E([0, 1, 0]), box: [0, 0, 100, 100] }],
  };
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
  expect(r.warnings.dateFromFile).toBe(1); // only the photo without a taken date is counted, so the person can be told
});
test('een datum in de bestandsnaam is geen gok en wordt niet als “zonder opnamedatum” geteld', async () => {
  const named = new File([plainJpeg()], 'IMG_20190615_101010.jpg', { type: 'image/jpeg', lastModified: Date.UTC(2024, 0, 1) });
  const r = await analyzeAll([named], { labeler, faces: noFaces, memory: mem(), decode: async () => bmp }, {});
  expect(r.items[0].takenAt?.getFullYear()).toBe(2019);
  expect(r.warnings.dateFromFile).toBe(0);
});

test('buildPlanInputs: familie wint van nee, onbeantwoorde groepen tellen niet', async () => {
  const faces: FaceDetector = { faces: async () => [[1, 0, 0], [0, 1, 0], [0, 0, 1]].map((embedding) => ({ embedding: E(embedding), box: null })) };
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

test('buildPlanInputs: ik wint van nee, maar verliest van vriend', async () => {
  const faces: FaceDetector = { faces: async () => [[1, 0, 0], [0, 1, 0], [0, 0, 1]].map((embedding) => ({ embedding: E(embedding), box: null })) };
  const r = await analyzeAll([file('a.jpg')], { labeler, faces, memory: mem(), decode: async () => bmp }, {});
  const [a, b, c] = r.faceGroups;
  const me = { id: 'x', embedding: a.embedding, relation: 'ik' as const };
  expect(buildPlanInputs(r, [me, { id: 'y', embedding: b.embedding, relation: 'nee' }])[0].relation).toBe('ik');
  expect(buildPlanInputs(r, [me, { id: 'z', embedding: c.embedding, relation: 'vriend' }])[0].relation).toBe('vriend');
});

test('faceGroup krijgt een scherpe uitsnede van het grootste gezicht, geknipt uit het origineel', async () => {
  const faces: FaceDetector = {
    faces: async () => [{ embedding: E([1, 0, 0]), box: [0, 0, 50, 50] }, { embedding: E([1, 0.01, 0]), box: [0, 0, 200, 200] }],
  };
  const sized = { width: 1000, close() {} } as unknown as ImageBitmap;
  const cropOriginal = async (f: File, box: number[], width: number) => `orig-${f.name}-${box[2]}-${width}`;
  const r = await analyzeAll([file('a.jpg')], { labeler, faces, memory: mem(), decode: async () => sized, cropOriginal }, {});
  expect(r.faceGroups[0].thumb).toBe('orig-a.jpg-200-1000');
  expect(r.faceGroups[0].size).toBeCloseTo(0.2);
});

test('scherpe uitsnedes worden een paar tegelijk gemaakt, en elk gezicht krijgt zijn eigen', async () => {
  const people = [[1, 0, 0], [0, 1, 0], [0, 0, 1], [-1, 0, 0], [0, -1, 0]];
  let nth = 0;
  const faces: FaceDetector = { faces: async () => [{ embedding: E(people[nth++]), box: [0, 0, 100, 100] }] };
  const sized = { width: 1000, close() {} } as unknown as ImageBitmap;
  let active = 0, most = 0;
  const cropOriginal = async (f: File) => {
    most = Math.max(most, ++active);
    await new Promise((r) => setTimeout(r, 5));
    active--;
    return `crop-${f.name}`;
  };
  const files = people.map((_, i) => file(`p${i}.jpg`));
  const r = await analyzeAll(files, { labeler, faces, memory: mem(), decode: async () => sized, cropOriginal }, { parallel: 7 });
  expect(r.faceGroups).toHaveLength(5);
  expect(r.faceGroups.map((g) => g.thumb)).toEqual(r.faceGroups.map((g) => `crop-p${g.itemIds[0].slice(1)}.jpg`));
  expect(most).toBe(3); // full-size decodes: several at once, but not all of them
});

test('huisdierfoto met één "gezicht" is een dier: geen vraag "Is dit familie?"', async () => {
  const pet: ContentLabeler = { label: async () => 'Honden' };
  const faces: FaceDetector = { faces: async () => [{ embedding: E([1, 0, 0]), box: [0, 0, 100, 100] }] };
  const r = await analyzeAll([file('hond.jpg')], { labeler: pet, faces, memory: mem(), decode: async () => bmp }, {});
  expect(r.faceGroups).toEqual([]);
});
test('huisdierfoto met meerdere gezichten behoudt de gezichten (mens met dier)', async () => {
  const pet: ContentLabeler = { label: async () => 'Honden' };
  const faces: FaceDetector = {
    faces: async () => [{ embedding: E([1, 0, 0]), box: [0, 0, 100, 100] }, { embedding: E([0, 1, 0]), box: [0, 0, 100, 100] }],
  };
  const r = await analyzeAll([file('mens-en-hond.jpg')], { labeler: pet, faces, memory: mem(), decode: async () => bmp }, {});
  expect(r.faceGroups).toHaveLength(2);
});

test('video: uitsnede komt uit het frame, want er is geen origineel beeld', async () => {
  const faces: FaceDetector = { faces: async () => [{ embedding: E([1, 0, 0]), box: [0, 0, 80, 80] }] };
  const crop = async (_b: ImageBitmap, box: number[]) => 'frame-' + box[2];
  const cropOriginal = async () => 'mag-niet-gebruikt-worden';
  const video = new File(['x'], 'v.mp4', { type: 'video/mp4' });
  const r = await analyzeAll([video], { labeler, faces, memory: mem(), frames: async () => [bmp], crop, cropOriginal }, {});
  expect(r.faceGroups[0].thumb).toBe('frame-80');
});

test('waarschuwingen: niet-decodeerbare bestanden en uitgeschakelde herkenning', async () => {
  const off: ContentLabeler = { label: async () => null, isDisabled: () => true };
  const facesOff: FaceDetector = { faces: async () => [], isDisabled: () => true };
  const decode = async (f: File) => (f.name.endsWith('heic') ? null : bmp);
  const r = await analyzeAll([file('a.heic', 'image/heic'), file('b.jpg')], { labeler: off, faces: facesOff, memory: mem(), decode }, {});
  expect(r.warnings).toEqual({ undecodable: 1, contentOff: true, facesOff: true, dateFromFile: 2 });
});

test('geleerde mappen gaan voor op de ingebouwde onderwerpen, en vingerafdrukken worden bewaard', async () => {
  const memory = mem();
  await memory.addExamples('Voetbal Daan', [[1, 0]]);
  const embs = [[0.8, 0.6], [0, 1]]; // cos 0.8 with the taught example, and 0 for the second photo
  let n = 0;
  const lab: ContentLabeler = { label: async () => 'Strand', describe: async () => ({ label: 'Strand', embedding: embs[n++] }) };
  const r = await analyzeAll([file('a.jpg'), file('b.jpg')], { labeler: lab, faces: noFaces, memory, decode: async () => bmp }, {});
  expect(r.contentLabels.get('m0')).toBe('Voetbal Daan');
  expect(r.contentLabels.get('m1')).toBe('Strand');
  expect(r.embeddings.get('m0')![0]).toBeCloseTo(0.8);
  expect(r.embeddings.get('m0')![1]).toBeCloseTo(0.6);
});

test('een video krijgt het onderwerp dat in de meeste beelden terugkomt', async () => {
  const seq = ['Strand', 'Honden', 'Honden'];
  let n = 0;
  const lab: ContentLabeler = { label: async () => null, describe: async () => ({ label: seq[n++], embedding: [1, 0] }) };
  const frames = async () => [bmp, bmp, bmp];
  const vid = new File([new Uint8Array(8)], 'v.mp4', { type: 'video/mp4' });
  const r = await analyzeAll([vid], { labeler: lab, faces: noFaces, memory: mem(), frames }, {});
  expect(r.contentLabels.get('m0')).toBe('Honden');
  expect(r.embeddings.get('m0')).toEqual([1, 0]);
});

test('een foto zonder onderwerp krijgt het onderwerp van een bijna identieke foto uit dezelfde reeks', async () => {
  const seq = [{ label: 'Honden', embedding: [1, 0] }, { label: null, embedding: [0.99, 0.141] }, { label: null, embedding: [0, 1] }];
  let n = 0;
  const lab: ContentLabeler = { label: async () => null, describe: async () => seq[n++] };
  const r = await analyzeAll([file('a.jpg'), file('b.jpg'), file('c.jpg')], { labeler: lab, faces: noFaces, memory: mem(), decode: async () => bmp }, {});
  expect(r.contentLabels.get('m1')).toBe('Honden');
  expect(r.contentLabels.get('m2')).toBeNull();
});

test('screenshots krijgen geen gezichtsvragen, komen in Schermafbeeldingen en worden geteld', async () => {
  const faces: FaceDetector = { faces: async () => [{ embedding: E([1, 0, 0]), box: [0, 0, 100, 100] }] };
  const seen: number[] = [];
  const r = await analyzeAll([file('Screenshot_1.png', 'image/png'), file('foto.jpg')],
    { labeler, faces, memory: mem(), decode: async () => bmp }, { onScreenshots: (n) => seen.push(n) });
  expect([...r.screenshots]).toEqual(['m0']);
  expect(r.contentLabels.get('m0')).toBe('Schermafbeeldingen');
  expect(r.contentLabels.get('m1')).toBe('Strand');
  expect(r.faceGroups).toHaveLength(1);
  expect(r.faceGroups[0].itemIds).toEqual(['m1']);
  expect(seen).toEqual([1]);
});

test('een onthouden woonplaats wint van de plek met de meeste foto’s (alleen vakantiefoto’s kiezen werkt)', async () => {
  const memory = mem();
  await memory.saveHome({ name: 'Maastricht', lat: 50.85, lon: 5.69 });
  const spain = (day: number) => new File([jpegWithExif({ date: `2025:07:${10 + day} 12:00:00`, lat: 41.39, lon: 2.17 })], `s${day}.jpg`, { type: 'image/jpeg' });
  const r = await analyzeAll([spain(0), spain(1), spain(2)], { labeler, faces: noFaces, memory, decode: async () => bmp }, {});
  expect(r.homeKnown).toBe(true);
  expect(r.trips.map((t) => t.label)).toEqual(['Vakantie Spanje']);
});

test('zonder onthouden woonplaats is het de plek met de meeste foto’s, en dat is nog niet bevestigd', async () => {
  const spain = (day: number) => new File([jpegWithExif({ date: `2025:07:${10 + day} 12:00:00`, lat: 41.39, lon: 2.17 })], `s${day}.jpg`, { type: 'image/jpeg' });
  const r = await analyzeAll([spain(0), spain(1), spain(2)], { labeler, faces: noFaces, memory: mem(), decode: async () => bmp }, {});
  expect(r.homeKnown).toBe(false);
  expect(r.home).not.toBeNull();
  expect(r.trips).toEqual([]);
});

test('dezelfde foto nog eens: uitkomst komt uit de cache, het model hoeft niet opnieuw te kijken', async () => {
  const { idbCache } = await import('../../src/pipeline/cache');
  const cache = idbCache(`c-${Math.random()}`);
  let decoded = 0, searched = 0;
  const deps = () => ({
    labeler, memory: mem(), cache,
    faces: { faces: async () => { searched++; return [{ embedding: E([1, 0, 0]), box: [0, 0, 100, 100] as [number, number, number, number] }]; } } as FaceDetector,
    decode: async () => { decoded++; return { close() {}, width: 1000 } as unknown as ImageBitmap; },
  });
  const f = () => ['a.jpg', 'b.jpg'].map((n) => new File([plainJpeg()], n, { type: 'image/jpeg', lastModified: 1_700_000_000_000 }));
  const first = await analyzeAll(f(), deps(), {});
  expect([decoded, searched]).toEqual([2, 2]);
  const second = await analyzeAll(f(), deps(), {});
  expect([decoded, searched]).toEqual([2, 2]); // nothing new was looked at
  expect(second.faceGroups).toHaveLength(first.faceGroups.length);
  expect(second.contentLabels.get('m0')).toBe('Strand');
});

test('een model dat uitviel vult de cache niet met lege uitkomsten', async () => {
  const { idbCache } = await import('../../src/pipeline/cache');
  const cache = idbCache(`c-${Math.random()}`);
  const broken: ContentLabeler = { label: async () => null, isDisabled: () => true };
  const same = () => new File([plainJpeg()], 'a.jpg', { type: 'image/jpeg', lastModified: 1_700_000_000_000 });
  await analyzeAll([same()], { labeler: broken, faces: noFaces, memory: mem(), cache, decode: async () => bmp }, {});
  let decoded = 0;
  await analyzeAll([same()], { labeler, faces: noFaces, memory: mem(), cache, decode: async () => { decoded++; return bmp; } }, {});
  expect(decoded).toBe(1);
});

test('een foto waarbij het model net te traag was komt niet in de cache; de volgende keer wordt hij opnieuw bekeken', async () => {
  const { idbCache } = await import('../../src/pipeline/cache');
  const cache = idbCache(`c-${Math.random()}`);
  let slow = 0;
  const hiccup: ContentLabeler = { label: async () => null, describe: async () => ({ label: null, embedding: null }), issues: () => slow };
  const same = () => new File([plainJpeg()], 'a.jpg', { type: 'image/jpeg', lastModified: 1_700_000_000_000 });
  const slowDecode = async () => { slow++; return bmp; }; // the model was too slow while this photo was looked at
  await analyzeAll([same()], { labeler: hiccup, faces: noFaces, memory: mem(), cache, decode: slowDecode }, {});
  let decoded = 0;
  await analyzeAll([same()], { labeler, faces: noFaces, memory: mem(), cache, decode: async () => { decoded++; return bmp; } }, {});
  expect(decoded).toBe(1);
});

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

test('meerdere bestanden tegelijk: zelfde uitkomst en volgorde als een voor een', async () => {
  const files = Array.from({ length: 12 }, (_, i) => file(`f${i}.jpg`));
  const run = async (parallel: number) => {
    let busy = 0, most = 0;
    // Later files finish first, so a wrong order would show.
    const decode = async (f: File) => ({ width: 100, close() {}, n: Number(f.name.slice(1, -4)) }) as unknown as ImageBitmap;
    const slow: ContentLabeler = {
      label: async () => null,
      describe: async (b) => {
        const { n } = b as unknown as { n: number };
        most = Math.max(most, ++busy);
        await wait((12 - n) % 5);
        busy--;
        return { label: n % 2 ? 'Strand' : 'Eten', embedding: null };
      },
    };
    const faces: FaceDetector = { faces: async (b) => [{ embedding: E((b as unknown as { n: number }).n % 3 ? [1, 0, 0] : [0, 1, 0]), box: [0, 0, 50, 50] }] };
    const progress: number[] = [];
    const r = await analyzeAll(files, { labeler: slow, faces, memory: mem(), decode, cropOriginal: async () => null }, { parallel, onProgress: (d) => progress.push(d) });
    return { r, most, progress };
  };
  const one = await run(1), four = await run(4);
  expect(one.most).toBe(1);
  expect(four.most).toBe(4);
  expect(four.r.items.map((i) => `${i.id}:${i.name}`)).toEqual(one.r.items.map((i) => `${i.id}:${i.name}`));
  expect([...four.r.contentLabels]).toEqual([...one.r.contentLabels]);
  expect(four.r.faceGroups).toEqual(one.r.faceGroups);
  expect(four.progress).toEqual([...four.progress].sort((a, b) => a - b));
  expect(four.progress.at(-1)).toBe(12);
});

test('stoppen tijdens meerdere tegelijk: geen nieuwe bestanden meer', async () => {
  const ctrl = new AbortController();
  let started = 0;
  const files = Array.from({ length: 40 }, (_, i) => file(`f${i}.jpg`));
  await expect(analyzeAll(files, { labeler, faces: noFaces, memory: mem(), decode: async () => { started++; await wait(1); return bmp; } },
    { parallel: 4, signal: ctrl.signal, onProgress: (d) => { if (d >= 4) ctrl.abort(); } })).rejects.toMatchObject({ name: 'AbortError' });
  await wait(20);
  expect(started).toBeLessThanOrEqual(8);
});
