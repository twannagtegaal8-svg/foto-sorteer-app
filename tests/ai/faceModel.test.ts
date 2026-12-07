import { createFaceDetector, loadFaces } from '../../src/ai/faceModel';

test('hangende gezichtsmodule geeft [] na de tijdslimiet en wordt daarna overgeslagen', async () => {
  let loads = 0;
  const d = createFaceDetector(async () => { loads++; return { detect: () => new Promise<never>(() => {}) } as never; }, 30);
  const t0 = Date.now();
  expect(await d.faces({} as ImageBitmap)).toEqual([]);
  expect(Date.now() - t0).toBeLessThan(500);
  expect(await d.faces({} as ImageBitmap)).toEqual([]);
  expect(loads).toBe(1);
});

test('isDisabled is waar na een time-out', async () => {
  const d = createFaceDetector(async () => ({ detect: () => new Promise<never>(() => {}) }) as never, 20);
  expect(d.isDisabled?.()).toBe(false);
  await d.faces({} as ImageBitmap);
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
