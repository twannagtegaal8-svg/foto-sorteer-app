import { sanitizeName, uniqueName } from '../../src/plan/names';

test('sanitizeName verwijdert verboden tekens', () => {
  expect(sanitizeName('Vakantie: Spanje/Portugal?')).toBe('Vakantie SpanjePortugal');
});
test('sanitizeName lege naam wordt Naamloos', () => {
  expect(sanitizeName('')).toBe('Naamloos');
  expect(sanitizeName('???')).toBe('Naamloos');
});
test('sanitizeName kapt af op 80 tekens', () => {
  expect(sanitizeName('a'.repeat(200))).toHaveLength(80);
});
test('sanitizeName verwijdert punt en spatie aan het eind (Windows)', () => {
  expect(sanitizeName('Foto’s. ')).toBe('Foto’s');
});
test('uniqueName voegt (2) toe vóór de extensie, hoofdletterongevoelig', () => {
  const taken = new Set<string>();
  expect(uniqueName('IMG_1.jpg', taken)).toBe('IMG_1.jpg');
  expect(uniqueName('img_1.JPG', taken)).toBe('img_1 (2).JPG');
  expect(uniqueName('IMG_1.jpg', taken)).toBe('IMG_1 (3).jpg');
});
test('sanitizeName vermijdt gereserveerde Windows-namen', () => {
  expect(sanitizeName('CON')).toBe('CON_');
});
test('sanitizeName verwijdert backslashes zodat er geen extra map ontstaat', () => {
  expect(sanitizeName('Vakantie\\Spanje')).toBe('VakantieSpanje');
});
