import { readDir } from '../../src/ui/views/kiezen';

type Fake = { kind: 'file' | 'directory'; name: string; getFile?: () => Promise<File>; entries?: () => AsyncIterable<[string, Fake]> };
let live = 0, peak = 0;
const file = (name: string, opts: { fail?: boolean } = {}): Fake => ({
  kind: 'file', name,
  async getFile() {
    live++; peak = Math.max(peak, live);
    await new Promise((r) => setTimeout(r, 1));
    live--;
    if (opts.fail) throw new DOMException('weg', 'NotFoundError');
    return new File(['x'], name);
  },
});
const dir = (name: string, kids: Fake[]): Fake => ({ kind: 'directory', name, async *entries() { for (const k of kids) yield [k.name, k] as [string, Fake]; } });
const read = async (d: Fake) => { const out: File[] = []; await readDir(d as unknown as FileSystemDirectoryHandle, out); return out.map((f) => f.name); };

beforeEach(() => { live = 0; peak = 0; });

test('leest ook submappen, in de volgorde van de map', async () => {
  expect(await read(dir('root', [file('a'), dir('sub', [file('b'), file('c')]), file('d')]))).toEqual(['a', 'b', 'c', 'd']);
});
test('haalt de bestanden van een grote map tegelijk op in plaats van één voor één', async () => {
  const names = Array.from({ length: 200 }, (_, i) => `f${i}`);
  expect(await read(dir('root', names.map((n) => file(n))))).toEqual(names);
  expect(peak).toBeGreaterThan(8);
  expect(peak).toBeLessThanOrEqual(32);
});
test('een bestand dat tijdens het lezen verdwijnt wordt overgeslagen, de rest komt gewoon mee', async () => {
  expect(await read(dir('root', [file('a'), file('weg', { fail: true }), file('c')]))).toEqual(['a', 'c']);
});
