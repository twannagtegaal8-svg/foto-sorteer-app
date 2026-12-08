// @vitest-environment jsdom
import { app } from '../../src/ui/store';
import { copyDiagnose, currentReport } from '../../src/ui/diagnose';

afterEach(() => { vi.unstubAllGlobals(); app.lastError = null; app.files = []; });

test('het rapport gebruikt de huidige staat, de laatste fout en geen bestandsnamen', () => {
  app.files = [new File(['x'], 'geheim.jpg')];
  app.lastError = { name: 'Error', message: 'kapot bij geheim.jpg' };
  const r = currentReport();
  expect(r).toMatch(/Aantal bestanden: 1/);
  expect(r).toMatch(/Laatste fout: Error/);
  expect(r).not.toMatch(/geheim/);
});
test('kopiëren gebruikt het klembord en meldt succes', async () => {
  const writeText = vi.fn(async () => undefined);
  vi.stubGlobal('navigator', { ...navigator, clipboard: { writeText }, userAgent: 'test' });
  expect(await copyDiagnose()).toBe(true);
  expect(writeText).toHaveBeenCalledWith(expect.stringContaining('Mapjesmaker diagnose'));
});
test('lukt het klembord niet, dan meldt het dat (zodat de knop een alternatief kan tonen)', async () => {
  vi.stubGlobal('navigator', { ...navigator, clipboard: { writeText: vi.fn(async () => { throw new Error('geweigerd'); }) }, userAgent: 'test' });
  expect(await copyDiagnose()).toBe(false);
});
