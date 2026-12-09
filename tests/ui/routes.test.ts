// @vitest-environment jsdom
import { routeFor } from '../../src/ui/shell';

test('bekende adressen leiden naar hun pagina', () => {
  expect(routeFor('#eerder', false)).toBe('eerder');
  expect(routeFor('#mensen', false)).toBe('mensen');
  expect(routeFor('#info', false)).toBe('info');
  expect(routeFor('', false)).toBe('sorteren');
  expect(routeFor('#onzin', true)).toBe('sorteren');
});
test('Contact bestaat pas als het formulier werkt: #contact toont anders de startpagina in plaats van een lege pagina', () => {
  expect(routeFor('#contact', false)).toBe('sorteren');
  expect(routeFor('#contact', true)).toBe('contact');
});

test('de pagina van één persoon hoort bij Mensen', () => {
  expect(routeFor('#mensen/abc-123', false)).toBe('mensen');
  expect(routeFor('#mensenx', false)).toBe('sorteren');
});
