import { saveHint } from '../../src/ui/device';

test('computer met mapondersteuning: zegt dat je rechtstreeks naar een map bewaart', () => {
  expect(saveHint({ folder: true, phone: false })).toMatch(/rechtstreeks in een map/);
});
test('telefoon: zegt dat je zipbestanden krijgt, ook als de browser mappen aankan', () => {
  expect(saveHint({ folder: false, phone: true })).toMatch(/zipbestanden/);
  expect(saveHint({ folder: true, phone: true })).toMatch(/zipbestanden/);
});
test('computer zonder mapondersteuning (Firefox, Safari): zipbestanden en een tip', () => {
  const t = saveHint({ folder: false, phone: false });
  expect(t).toMatch(/zipbestanden/);
  expect(t).toMatch(/Chrome of Edge/);
});
