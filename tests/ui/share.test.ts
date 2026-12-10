import { canCopyImage, canShareFile, copyImage, shareFile } from '../../src/ui/share';

const file = new File(['x'], 'a.jpg', { type: 'image/jpeg' });
afterEach(() => vi.unstubAllGlobals());

test('zonder Web Share API: niet beschikbaar', async () => {
  vi.stubGlobal('navigator', {});
  expect(canShareFile(file)).toBe(false);
  expect(await shareFile(file, 'T')).toBe('unsupported');
});

test('een browser die geen bestanden kan delen: niet beschikbaar', () => {
  vi.stubGlobal('navigator', { share: async () => {}, canShare: () => false });
  expect(canShareFile(file)).toBe(false);
});

test('gedeeld, geannuleerd en mislukt worden uit elkaar gehouden', async () => {
  const share = vi.fn(async () => {});
  vi.stubGlobal('navigator', { share, canShare: () => true });
  expect(await shareFile(file, 'Toen en nu')).toBe('shared');
  expect(share).toHaveBeenCalledWith({ files: [file], title: 'Toen en nu' });
  share.mockRejectedValueOnce(Object.assign(new Error('nee'), { name: 'AbortError' }));
  expect(await shareFile(file, 'T')).toBe('cancelled');
  share.mockRejectedValueOnce(Object.assign(new Error('stuk'), { name: 'NotAllowedError' }));
  expect(await shareFile(file, 'T')).toBe('failed');
});

test('plaatje kopiëren: alleen waar de browser dat kan, en een mislukking wordt gemeld', async () => {
  const png = Promise.resolve(new Blob(['x'], { type: 'image/png' }));
  vi.stubGlobal('navigator', {});
  expect(canCopyImage()).toBe(false);
  expect(await copyImage(png)).toBe('unsupported');

  const write = vi.fn(async () => {});
  vi.stubGlobal('navigator', { clipboard: { write } });
  vi.stubGlobal('ClipboardItem', class { constructor(public data: unknown) {} });
  expect(canCopyImage()).toBe(true);
  expect(await copyImage(png)).toBe('copied');
  write.mockRejectedValueOnce(new Error('geen toestemming'));
  expect(await copyImage(png)).toBe('failed');
});
