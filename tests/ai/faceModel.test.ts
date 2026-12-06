import { createFaceDetector } from '../../src/ai/faceModel';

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
