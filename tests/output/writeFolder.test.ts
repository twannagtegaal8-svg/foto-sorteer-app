import { supportsFolderWrite, writeToFolder, WriteInterruptedError } from '../../src/output/writeFolder';
import type { PlanEntry } from '../../src/types';
import { FakeDir, asDir } from './helpers';

const entry = (id: string, fileName = `${id}.jpg`): PlanEntry => ({ itemId: id, dirs: ["Foto's 2026", "Foto's Familie"], fileName });
const files = (...ids: string[]) => new Map(ids.map((id) => [id, new File([id], `${id}.jpg`)]));

test('schrijft elk bestand op zijn pad', async () => {
  const root = new FakeDir();
  await writeToFolder(asDir(root), [entry('a'), entry('b')], files('a', 'b'), {});
  const leaf = root.dirs.get("Foto's 2026")!.dirs.get("Foto's Familie")!;
  expect([...leaf.files.keys()]).toEqual(['a.jpg', 'b.jpg']);
});
test('een andere foto met dezelfde naam wordt niet overschreven maar krijgt (2)', async () => {
  const root = new FakeDir();
  await writeToFolder(asDir(root), [entry('a')], files('a'), {});
  await writeToFolder(asDir(root), [entry('a')], new Map([['a', new File(['iets anders'], 'a.jpg')]]), {});
  const leaf = root.dirs.get("Foto's 2026")!.dirs.get("Foto's Familie")!;
  expect([...leaf.files.keys()].sort()).toEqual(['a (2).jpg', 'a.jpg']);
});
test('dezelfde foto nog eens bewaren voegt niets toe en wordt als al aanwezig gemeld', async () => {
  const root = new FakeDir();
  expect(await writeToFolder(asDir(root), [entry('a'), entry('b')], files('a', 'b'), {})).toEqual({ written: 2, skipped: 0 });
  const again = await writeToFolder(asDir(root), [entry('a'), entry('b')], files('a', 'b'), {});
  expect(again).toEqual({ written: 0, skipped: 2 });
  expect(root.dirs.get("Foto's 2026")!.dirs.get("Foto's Familie")!.files.size).toBe(2);
});
test('een kopie met (2) die al dezelfde inhoud heeft, wordt ook herkend', async () => {
  const root = new FakeDir();
  await writeToFolder(asDir(root), [entry('a')], files('a'), {});
  await writeToFolder(asDir(root), [entry('a')], new Map([['a', new File(['x'], 'a.jpg')]]), {});
  const again = await writeToFolder(asDir(root), [entry('a')], new Map([['a', new File(['x'], 'a.jpg')]]), {});
  expect(again.skipped).toBe(1);
  expect(root.dirs.get("Foto's 2026")!.dirs.get("Foto's Familie")!.files.size).toBe(2);
});
test('abort laat reeds geschreven bestanden staan en meldt hoeveel er klaar zijn', async () => {
  const root = new FakeDir();
  const ctrl = new AbortController();
  const err = await writeToFolder(asDir(root), [entry('a'), entry('b'), entry('c')], files('a', 'b', 'c'), {
    signal: ctrl.signal, onProgress: (d) => { if (d === 1) ctrl.abort(); },
  }).catch((e) => e);
  expect(err).toBeInstanceOf(WriteInterruptedError);
  expect(err.done).toBe(1);
  expect(root.dirs.get("Foto's 2026")!.dirs.get("Foto's Familie")!.files.size).toBe(1);
});
test('schrijffout meldt hoeveel er klaar zijn, bronbestand blijft onaangeroerd', async () => {
  const root = new FakeDir();
  const src = files('a', 'b');
  const bad = new Map(src); bad.delete('b'); // 'b' is missing -> failure
  const err = await writeToFolder(asDir(root), [entry('a'), entry('b')], bad, {}).catch((e) => e);
  expect(err).toBeInstanceOf(WriteInterruptedError);
  expect(err.done).toBe(1);
  expect(await src.get('a')!.text()).toBe('a');
});
test('supportsFolderWrite: alleen desktop-browser met showDirectoryPicker', () => {
  expect(supportsFolderWrite({ showDirectoryPicker() {}, navigator: { userAgent: 'Mozilla/5.0 (Windows NT 10.0) Chrome/130' } })).toBe(true);
  expect(supportsFolderWrite({ showDirectoryPicker() {}, navigator: { userAgent: 'Mozilla/5.0 (Linux; Android 14) Mobile Chrome/130' } })).toBe(false);
  expect(supportsFolderWrite({ navigator: { userAgent: 'Firefox' } })).toBe(false);
});
