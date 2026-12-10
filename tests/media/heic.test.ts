import { createHeicDecoder } from '../../src/media/heic';
import { createPool } from '../../src/ai/pool';

const bmp = (tag: string) => ({ tag, close() {} }) as unknown as ImageBitmap;
const job = new Blob(['x']);
const pool = (run: (j: unknown) => Promise<unknown>) => ({ run, rest: vi.fn(), close: vi.fn() });

test('gebruikt de werkers; de omzetter op de pagina blijft dan ongebruikt', async () => {
  const p = pool(async () => bmp('werker'));
  const direct = vi.fn(async () => bmp('pagina'));
  const decode = createHeicDecoder(async () => p as never, direct, 5);
  expect((await decode(job) as unknown as { tag: string }).tag).toBe('werker');
  expect(direct).not.toHaveBeenCalled();
});

test('kan er geen werker starten, dan zet de pagina het om', async () => {
  const decode = createHeicDecoder(async () => { throw new Error('geen werker'); }, async () => bmp('pagina'), 5);
  expect((await decode(job) as unknown as { tag: string }).tag).toBe('pagina');
});

test('meldt de werker dat het bestand niet lukt, dan probeert de pagina het nog één keer en de werkers blijven', async () => {
  let n = 0;
  const p = pool(async () => (n++ === 0 ? { failed: 'kapot' } : bmp('werker')));
  const direct = vi.fn(async () => { throw new Error('ook de pagina niet'); });
  const decode = createHeicDecoder(async () => p as never, direct, 5);
  await expect(decode(job)).rejects.toThrow('ook de pagina niet');
  expect((await decode(job) as unknown as { tag: string }).tag).toBe('werker');
});

test('crasht de werker, dan doet de pagina het en komt er daarna een verse werker', async () => {
  const dood = pool(async () => { throw new Error('crash'); });
  const vers = pool(async () => bmp('vers'));
  const make = vi.fn().mockResolvedValueOnce(dood).mockResolvedValueOnce(vers);
  const decode = createHeicDecoder(make as never, async () => bmp('pagina'), 5);
  expect((await decode(job) as unknown as { tag: string }).tag).toBe('pagina');
  expect(dood.close).toHaveBeenCalled();
  expect((await decode(job) as unknown as { tag: string }).tag).toBe('vers');
});

test('na een stille periode geven de extra werkers hun geheugen terug', async () => {
  vi.useFakeTimers();
  const p = pool(async () => bmp('werker'));
  const decode = createHeicDecoder(async () => p as never, async () => bmp('pagina'), 1000);
  await decode(job);
  expect(p.rest).not.toHaveBeenCalled();
  await vi.advanceTimersByTimeAsync(1001);
  expect(p.rest).toHaveBeenCalledTimes(1);
  vi.useRealTimers();
});

test('een kapot bestand tussen veel andere: de rest komt gewoon door en de werkers blijven', async () => {
  const bad = new Blob(['kapot']);
  // A real conversion takes a while: jobs are still waiting when the bad one is found out.
  const slowly = <T>(v: T) => new Promise<T>((r) => setTimeout(() => r(v), 5));
  const make = vi.fn(() => createPool(async () => ({ run: (j: { blob: Blob }) => slowly(j.blob === bad ? { failed: 'kapot' } : bmp('werker')) }), 1));
  const decode = createHeicDecoder(make as never, async () => { throw new Error('ook de pagina niet'); }, 5);
  const results = await Promise.allSettled([decode(job), decode(bad), decode(job), decode(job)]);
  expect(results.map((r) => r.status)).toEqual(['fulfilled', 'rejected', 'fulfilled', 'fulfilled']);
  expect(make).toHaveBeenCalledTimes(1);
});
