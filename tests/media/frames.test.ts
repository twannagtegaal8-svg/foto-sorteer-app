import { decodeImage, looksHeic, openImage } from '../../src/media/frames';

const bitmap = { width: 10, height: 10, close() {} } as unknown as ImageBitmap;
const convert = vi.fn(async (_args?: unknown) => bitmap);
vi.mock('heic-to/csp', () => ({ heicTo: (a: unknown) => convert(a), isHeic: async () => true }));

afterEach(() => { vi.unstubAllGlobals(); convert.mockClear(); });

test('looksHeic kent iPhone-bestanden aan naam of type', () => {
  expect(looksHeic(new File([''], 'IMG_0001.HEIC'))).toBe(true);
  expect(looksHeic(new File([''], 'x', { type: 'image/heif' }))).toBe(true);
  expect(looksHeic(new File([''], 'foto.jpg', { type: 'image/jpeg' }))).toBe(false);
});

test('een foto die de browser zelf kan lezen wordt niet geconverteerd', async () => {
  vi.stubGlobal('createImageBitmap', async () => bitmap);
  expect(await openImage(new File([''], 'a.jpg'))).toBe(bitmap);
  expect(convert).not.toHaveBeenCalled();
});

test('een HEIC-foto die de browser niet kan lezen gaat via de omzetter, met dezelfde afmetingen', async () => {
  vi.stubGlobal('createImageBitmap', async () => { throw new Error('niet te lezen'); });
  const out = await openImage(new File([''], 'a.heic'), { resizeWidth: 1024 });
  expect(out).toBe(bitmap);
  expect(convert).toHaveBeenCalledWith(expect.objectContaining({ type: 'bitmap', options: { resizeWidth: 1024 } }));
});

test('een kapot gewoon bestand geeft null, zonder omzetter', async () => {
  vi.stubGlobal('createImageBitmap', async () => { throw new Error('kapot'); });
  expect(await decodeImage(new File([''], 'a.jpg'))).toBeNull();
  expect(convert).not.toHaveBeenCalled();
});

test('een HEIC die ook de omzetter niet aankan geeft null (de sortering gaat gewoon door)', async () => {
  vi.stubGlobal('createImageBitmap', async () => { throw new Error('niet te lezen'); });
  convert.mockRejectedValueOnce(new Error('kapot'));
  expect(await decodeImage(new File([''], 'a.heic'))).toBeNull();
});
