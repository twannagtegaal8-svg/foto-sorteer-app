import { decodeImage, extractFrames, looksHeic, openImage, resetVideoStalls } from '../../src/media/frames';

const bitmap = { width: 10, height: 10, close() {} } as unknown as ImageBitmap;
const convert = vi.fn(async (_args?: unknown) => bitmap);
vi.mock('heic-to/csp', () => ({ heicTo: (a: unknown) => convert(a), isHeic: async () => true }));

afterEach(() => { vi.unstubAllGlobals(); convert.mockClear(); resetVideoStalls(); });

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

test('een browser die resizeWidth negeert (Safari) levert toch een verkleinde foto en geeft het grote beeld vrij', async () => {
  const big = { width: 4000, height: 3000, close: vi.fn() } as unknown as ImageBitmap;
  const small = { width: 1024, height: 768, close() {} } as unknown as ImageBitmap;
  let canvasSize: [number, number] | null = null;
  vi.stubGlobal('OffscreenCanvas', class { constructor(public width: number, public height: number) { canvasSize = [width, height]; } getContext() { return { drawImage() {} }; } });
  vi.stubGlobal('createImageBitmap', vi.fn(async (src: unknown) => (src instanceof File ? big : small)));
  const out = await decodeImage(new File(['x'], 'a.jpg'));
  expect(out).toBe(small);
  expect(canvasSize).toEqual([1024, 768]);
  expect(big.close).toHaveBeenCalled();
});
test('een foto die al klein genoeg is blijft zoals ze is', async () => {
  const ok = { width: 1024, height: 683, close: vi.fn() } as unknown as ImageBitmap;
  vi.stubGlobal('createImageBitmap', async () => ok);
  expect(await decodeImage(new File(['x'], 'a.jpg'))).toBe(ok);
  expect(ok.close).not.toHaveBeenCalled();
});

/** A video element that does what the test says: loads (or not) and seeks (or not), the first `seeks` times. */
function fakeVideo({ loads, seeks }: { loads: boolean; seeks: number }) {
  let left = seeks;
  const video: Record<string, unknown> = { videoWidth: 100, videoHeight: 50, duration: 10, removeAttribute: vi.fn(), onloadeddata: null, onseeked: null };
  Object.defineProperty(video, 'src', { set() { if (loads) setTimeout(() => (video.onloadeddata as () => void)?.(), 0); } });
  Object.defineProperty(video, 'currentTime', { set() { if (left-- > 0) setTimeout(() => (video.onseeked as () => void)?.(), 0); } });
  vi.stubGlobal('document', { createElement: () => video });
  vi.stubGlobal('OffscreenCanvas', class { width = 100; height = 50; getContext() { return { drawImage() {} }; } });
  vi.stubGlobal('createImageBitmap', async () => bitmap);
  return video;
}
const mp4 = () => new File(['x'], 'a.mp4');

test('een video die nooit laadt geeft na de time-out een lege lijst in plaats van eeuwig te wachten', async () => {
  vi.useFakeTimers();
  try {
    const video = fakeVideo({ loads: false, seeks: 0 });
    const run = extractFrames(mp4(), 3, 1000);
    await vi.advanceTimersByTimeAsync(1000);
    expect(await run).toEqual([]);
    expect(video.removeAttribute).toHaveBeenCalledWith('src'); // cleaned up as well
  } finally { vi.useRealTimers(); }
});
test('een video waarvan het zoeken blijft hangen geeft de beelden die al klaar waren', async () => {
  vi.useFakeTimers();
  try {
    fakeVideo({ loads: true, seeks: 1 });
    const run = extractFrames(mp4(), 3, 1000);
    await vi.advanceTimersByTimeAsync(10); // the video opens and the first frame is taken
    await vi.advanceTimersByTimeAsync(1000); // the second jump never answers
    expect(await run).toHaveLength(1);
  } finally { vi.useRealTimers(); }
});
test('een gewone video geeft alle beelden', async () => {
  fakeVideo({ loads: true, seeks: 3 });
  expect(await extractFrames(mp4(), 3, 1000)).toHaveLength(3);
});

test('na een paar video\'s die blijven hangen wacht de volgende niet meer de volle tijd (een browser die video niet laat laden)', async () => {
  vi.useFakeTimers();
  try {
    for (let i = 0; i < 3; i++) {
      fakeVideo({ loads: false, seeks: 0 });
      const run = extractFrames(mp4(), 3, 10_000);
      await vi.advanceTimersByTimeAsync(10_000);
      expect(await run).toEqual([]);
    }
    fakeVideo({ loads: false, seeks: 0 });
    let done = false;
    const run = extractFrames(mp4(), 3, 10_000).then((r) => { done = true; return r; });
    await vi.advanceTimersByTimeAsync(3_000);
    expect(done).toBe(true);
    expect(await run).toEqual([]);
  } finally { vi.useRealTimers(); }
});
test('een video die wel werkt zet de teller weer op nul', async () => {
  vi.useFakeTimers();
  try {
    for (let i = 0; i < 2; i++) { fakeVideo({ loads: false, seeks: 0 }); const r = extractFrames(mp4(), 3, 10_000); await vi.advanceTimersByTimeAsync(10_000); await r; }
    fakeVideo({ loads: true, seeks: 3 });
    const ok = extractFrames(mp4(), 3, 10_000);
    await vi.advanceTimersByTimeAsync(10);
    expect(await ok).toHaveLength(3);
    for (let i = 0; i < 2; i++) { fakeVideo({ loads: false, seeks: 0 }); const r = extractFrames(mp4(), 3, 10_000); await vi.advanceTimersByTimeAsync(10_000); await r; }
    fakeVideo({ loads: false, seeks: 0 });
    let done = false;
    const run = extractFrames(mp4(), 3, 10_000).then((r) => { done = true; return r; });
    await vi.advanceTimersByTimeAsync(3_000);
    expect(done).toBe(false); // only two stalls since the last success: still the full wait
    await vi.advanceTimersByTimeAsync(7_000);
    await run;
  } finally { vi.useRealTimers(); }
});
