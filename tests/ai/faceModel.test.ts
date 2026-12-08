import { createFaceDetector, loadFaces } from '../../src/ai/faceModel';

const hang = () => new Promise<never>(() => {});
const none = { face: [] };
const f = {} as ImageBitmap;

test('hangende gezichtsmodule geeft [] na de tijdslimiet en wordt na drie keer achter elkaar overgeslagen', async () => {
  let loads = 0, detects = 0;
  const d = createFaceDetector(async () => { loads++; return { detect: () => { detects++; return hang(); } } as never; }, 30);
  const t0 = Date.now();
  expect(await d.faces(f)).toEqual([]);
  expect(Date.now() - t0).toBeLessThan(500);
  expect(d.isDisabled?.()).toBe(false);
  await d.faces(f); await d.faces(f);
  expect(d.isDisabled?.()).toBe(true);
  expect(await d.faces(f)).toEqual([]);
  expect(loads).toBe(1);
  expect(detects).toBe(3);
});

test('één time-out zet gezichtsherkenning niet uit: de volgende foto wordt gewoon bekeken', async () => {
  let n = 0;
  const d = createFaceDetector(async () => ({ detect: () => (++n === 1 ? hang() : Promise.resolve(none)) }) as never, 30);
  await d.faces(f);
  expect(d.isDisabled?.()).toBe(false);
  expect(await d.faces(f)).toEqual([]);
  expect(n).toBe(2);
});

test('een geslaagde foto tussendoor zet de telling van time-outs weer op nul', async () => {
  const plan = ['hang', 'hang', 'ok', 'hang', 'hang', 'ok'];
  let i = 0;
  const d = createFaceDetector(async () => ({ detect: () => (plan[i++] === 'hang' ? hang() : Promise.resolve(none)) }) as never, 30);
  for (let n = 0; n < plan.length; n++) await d.faces(f);
  expect(d.isDisabled?.()).toBe(false);
});

test('issues telt de time-outs', async () => {
  let n = 0;
  const d = createFaceDetector(async () => ({ detect: () => (++n === 1 ? hang() : Promise.resolve(none)) }) as never, 30);
  expect(d.issues?.()).toBe(0);
  await d.faces(f); await d.faces(f);
  expect(d.issues?.()).toBe(1);
});

test('een model dat niet kan laden zet herkenning meteen uit', async () => {
  const d = createFaceDetector(async () => { throw new Error('offline'); }, 30);
  await d.faces(f);
  expect(d.isDisabled?.()).toBe(true);
});

test('warm laadt de gezichtsmodellen alvast, één keer', async () => {
  let loads = 0;
  const d = createFaceDetector(async () => { loads++; return { detect: async () => ({ face: [] }) } as never; });
  d.warm!(); d.warm!();
  expect(await d.faces({} as ImageBitmap)).toEqual([]);
  expect(loads).toBe(1);
  const broken = createFaceDetector(async () => { throw new Error('offline'); });
  expect(() => broken.warm!()).not.toThrow();
  expect(await broken.faces({} as ImageBitmap)).toEqual([]);
});

test('kan het niet in een achtergrondproces, dan zoekt de pagina zelf naar gezichten', async () => {
  const page = { detect: async () => ({ face: [] }) };
  expect(await loadFaces(async () => { throw new Error('geen webgl'); }, async () => page)).toBe(page);
  const worker = { detect: async () => ({ face: [] }) };
  expect(await loadFaces(async () => worker, async () => page)).toBe(worker);
});
