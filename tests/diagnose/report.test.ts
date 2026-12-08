import { buildReport, redact } from '../../src/diagnose/report';

const base = {
  userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) Safari/604.1', phone: true, folderWrite: false,
  step: 'controleren', files: 120, warnings: { undecodable: 2, contentOff: true, facesOff: false, dateFromFile: 5 }, error: null,
};

test('het rapport bevat apparaat, stap, aantallen en waarschuwingen', () => {
  const r = buildReport(base);
  expect(r).toMatch(/iPhone/);
  expect(r).toMatch(/telefoon/i);
  expect(r).toMatch(/zip/i);
  expect(r).toMatch(/controleren/);
  expect(r).toMatch(/120/);
  expect(r).toMatch(/onderwerpen.*uit/i);
  expect(r).toMatch(/geen opnamedatum: 5/);
});
test('zonder fout en zonder analyse staat er geen foutregel en geen onzin', () => {
  const r = buildReport({ ...base, warnings: null, files: 0 });
  expect(r).not.toMatch(/undefined|null|NaN/);
  expect(r).not.toMatch(/Laatste fout/);
});
test('een fout komt erin, maar bestandsnamen en paden niet', () => {
  const r = buildReport({ ...base, error: { name: 'NotAllowedError', message: 'Kon C:\\Users\\Jan\\Foto\\vakantie 2024.JPG en /var/IMG_0001.heic niet lezen' } });
  expect(r).toMatch(/NotAllowedError/);
  expect(r).not.toMatch(/vakantie|IMG_0001|Jan/);
  expect(r).toMatch(/\[bestand\]/);
});
test('redact kapt lange meldingen af', () => {
  expect(redact('x'.repeat(1000)).length).toBeLessThanOrEqual(300);
});
