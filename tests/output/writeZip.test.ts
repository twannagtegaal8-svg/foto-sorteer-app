import { unzipSync } from 'fflate';
import { writeZips } from '../../src/output/writeZip';
import type { PlanEntry } from '../../src/types';

const entry = (id: string, dir0 = "Foto's 2026", name = `${id}.jpg`): PlanEntry => ({ itemId: id, dirs: [dir0, "Foto's Familie"], fileName: name });
const file = (id: string, size = 10) => new File([new Uint8Array(size).fill(7)], `${id}.jpg`);

async function collect(g: AsyncGenerator<{ name: string; blob: Blob }>) {
  const out: { name: string; blob: Blob }[] = [];
  for await (const z of g) out.push(z);
  return out;
}
const names = async (b: Blob) => Object.keys(unzipSync(new Uint8Array(await b.arrayBuffer()))).sort();

test('zip bevat dezelfde paden als het plan, één zip per bovenste map', async () => {
  const entries = [entry('a'), entry('b', "Video's 2026", 'b.mp4')];
  const zips = await collect(writeZips(entries, new Map([['a', file('a')], ['b', file('b')]])));
  expect(zips.map((z) => z.name).sort()).toEqual(["Foto's 2026.zip", "Video's 2026.zip"]);
  const foto = zips.find((z) => z.name === "Foto's 2026.zip")!;
  expect(await names(foto.blob)).toEqual(["Foto's 2026/Foto's Familie/a.jpg"]);
});
test('bestandsinhoud blijft gelijk', async () => {
  const [z] = await collect(writeZips([entry('a')], new Map([['a', file('a', 50)]])));
  const content = unzipSync(new Uint8Array(await z.blob.arrayBuffer()))["Foto's 2026/Foto's Familie/a.jpg"];
  expect(content).toHaveLength(50);
  expect(content[0]).toBe(7);
});
test('te grote map wordt gesplitst in delen', async () => {
  const ids = ['a', 'b', 'c'];
  const zips = await collect(writeZips(ids.map((i) => entry(i)), new Map(ids.map((i) => [i, file(i, 100)])), undefined, 150));
  expect(zips.map((z) => z.name)).toEqual(["Foto's 2026.zip", "Foto's 2026 deel 2.zip", "Foto's 2026 deel 3.zip"]);
});
test('voortgang loopt tot totaal', async () => {
  const seen: number[] = [];
  await collect(writeZips([entry('a'), entry('b')], new Map([['a', file('a')], ['b', file('b')]]), (d) => seen.push(d)));
  expect(seen.at(-1)).toBe(2);
});
test('stoppen werkt ook midden in een zipbestand, niet pas na het hele deel', async () => {
  const ctrl = new AbortController();
  const seen: number[] = [];
  const run = collect(writeZips([entry('a'), entry('b'), entry('c')], new Map([['a', file('a')], ['b', file('b')], ['c', file('c')]]), (d) => { seen.push(d); ctrl.abort(); }, undefined, ctrl.signal));
  await expect(run).rejects.toThrow(expect.objectContaining({ name: 'AbortError' }) as never);
  expect(seen).toEqual([1]);
});
test.each([0, -1, 315532799000, 4102444800000])('bestand met ongeldige wijzigingsdatum (%s) wordt toch gezipt', async (lastModified) => {
  const f = new File([new Uint8Array(5).fill(1)], 'a.jpg', { lastModified });
  const [z] = await collect(writeZips([entry('a')], new Map([['a', f]])));
  expect(await names(z.blob)).toEqual(["Foto's 2026/Foto's Familie/a.jpg"]);
});
test('bestand met geldige wijzigingsdatum behoudt zijn jaar in de zip', async () => {
  const f = new File([new Uint8Array(5)], 'a.jpg', { lastModified: new Date(2020, 5, 15, 12, 0, 0).getTime() });
  const [z] = await collect(writeZips([entry('a')], new Map([['a', f]])));
  const head = new DataView(await z.blob.arrayBuffer());
  expect(((head.getUint16(12, true) >> 9) & 127) + 1980).toBe(2020); // DOS date of the first local file header
});
