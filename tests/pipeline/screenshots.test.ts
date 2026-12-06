import { isScreenshot, SCREENSHOT_LABEL } from '../../src/pipeline/screenshots';

test('de bestandsnaam alleen is genoeg, ook in het Nederlands en voor schermopnamen', () => {
  for (const name of ['Screenshot_2025-01-02.png', 'Schermafbeelding 2025-03-01 om 10.00.png', 'Screen Shot 2020.png', 'Schermopname 12.mov', 'screen-recording.mp4', 'IMG_screenshot.jpg'])
    expect(isScreenshot({ name, label: null })).toBe(true);
});
test('een scherm op de foto zonder camera is een screenshot, met camera een gewone foto', () => {
  expect(isScreenshot({ name: 'IMG_1.png', label: SCREENSHOT_LABEL })).toBe(true);
  expect(isScreenshot({ name: 'IMG_1.jpg', label: SCREENSHOT_LABEL, camera: true })).toBe(false);
});
test('gewone foto’s zijn geen screenshots', () => {
  expect(isScreenshot({ name: 'IMG_1.jpg', label: 'Honden' })).toBe(false);
  expect(isScreenshot({ name: 'vakantie.jpg', label: null })).toBe(false);
});
