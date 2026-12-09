import { faceFrame, laterLabel } from '../../src/people/thenNow';

const d = (s: string) => new Date(s + 'T12:00:00');

test('laterLabel: dagen, weken, maanden, jaren', () => {
  expect(laterLabel(d('2024-05-01'), d('2024-05-04'))).toBe('3 dagen later');
  expect(laterLabel(d('2024-05-01'), d('2024-05-22'))).toBe('3 weken later');
  expect(laterLabel(d('2024-01-10'), d('2024-09-12'))).toBe('8 maanden later');
  expect(laterLabel(d('2019-03-02'), d('2024-03-02'))).toBe('5 jaar later');
  expect(laterLabel(d('2021-01-15'), d('2022-05-20'))).toBe('1 jaar en 4 maanden later');
  expect(laterLabel(d('2021-01-15'), d('2023-01-14'))).toBe('1 jaar en 11 maanden later');
  expect(laterLabel(d('2021-05-01'), d('2021-05-01'))).toBe('Dezelfde dag');
});

test('faceFrame: houdt de verhouding, blijft binnen de foto en bevat het gezicht', () => {
  for (const [box, size] of [
    [[400, 300, 120, 140], [1024, 768]], [[5, 5, 90, 100], [1024, 683]], [[900, 600, 110, 130], [1024, 683]], [[300, 400, 200, 220], [768, 1024]],
  ] as [number[], [number, number]][]) {
    const f = faceFrame(box, size, 4 / 5);
    expect(f.sw / f.sh).toBeCloseTo(4 / 5, 5);
    expect(f.sx).toBeGreaterThanOrEqual(0); expect(f.sy).toBeGreaterThanOrEqual(0);
    expect(f.sx + f.sw).toBeLessThanOrEqual(size[0] + 1e-6); expect(f.sy + f.sh).toBeLessThanOrEqual(size[1] + 1e-6);
    const cx = box[0] + box[2] / 2, cy = box[1] + box[3] / 2;
    expect(cx).toBeGreaterThanOrEqual(f.sx); expect(cx).toBeLessThanOrEqual(f.sx + f.sw);
    expect(cy).toBeGreaterThanOrEqual(f.sy); expect(cy).toBeLessThanOrEqual(f.sy + f.sh);
  }
});

test('faceFrame: een klein gezicht in een grote foto krijgt een ruim kader eromheen, het gezicht staat boven het midden', () => {
  const f = faceFrame([400, 300, 100, 120], [2000, 2000], 4 / 5);
  expect(f.sw).toBeCloseTo(260, 0); // face is about 38% of the width
  expect((300 + 60 - f.sy) / f.sh).toBeCloseTo(0.4, 1);
});

test('faceFrame zonder gezicht: het midden van de foto', () => {
  const f = faceFrame(null, [1000, 500], 4 / 5);
  expect(f.sw / f.sh).toBeCloseTo(4 / 5, 5);
  expect(f.sx + f.sw / 2).toBeCloseTo(500, 3);
  expect(f.sh).toBeCloseTo(500, 3);
});
