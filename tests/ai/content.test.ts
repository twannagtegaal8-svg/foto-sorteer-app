import { createClipLabeler, LABELS } from '../../src/ai/content';
import { decodeImage } from '../../src/media/frames';

const bmp = {} as ImageBitmap;
const fake = (out: { label: string; score: number }[]) => async () => async () => out;

test('label geeft null onder de zekerheidsdrempel', async () => {
  const l = createClipLabeler(fake([{ label: LABELS[0].prompt, score: 0.3 }, { label: LABELS[1].prompt, score: 0.2 }]));
  expect(await l.label(bmp)).toBeNull();
});
test('label geeft het Nederlandse label bij voldoende zekerheid', async () => {
  const l = createClipLabeler(fake([{ label: LABELS[0].prompt, score: 0.9 }]));
  expect(await l.label(bmp)).toBe(LABELS[0].nl);
});
test('"iets anders" als winnaar geeft null', async () => {
  const l = createClipLabeler(fake([{ label: 'something else', score: 0.95 }]));
  expect(await l.label(bmp)).toBeNull();
});
test('model dat faalt geeft null en gooit niet', async () => {
  const l = createClipLabeler(async () => async () => { throw new Error('boem'); });
  expect(await l.label(bmp)).toBeNull();
});
test('decodeImage geeft null voor een bestand dat niet decodeert', async () => {
  const create = async () => { throw new Error('kan niet'); };
  expect(await decodeImage(new File([new Uint8Array([1])], 'x.heic'), create as never)).toBeNull();
});

test('hangend model geeft null na de tijdslimiet en wordt daarna overgeslagen', async () => {
  let calls = 0;
  const hang = async () => async () => { calls++; return new Promise<never>(() => {}); };
  const l = createClipLabeler(hang, 30);
  const t0 = Date.now();
  expect(await l.label(bmp)).toBeNull();
  expect(Date.now() - t0).toBeLessThan(500);
  expect(await l.label(bmp)).toBeNull();
  expect(calls).toBe(1);
});
