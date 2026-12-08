// @vitest-environment jsdom
import { askConfirm } from '../../src/ui/confirm';

// jsdom has no <dialog> methods yet: give it the small part of the real behaviour that the venster uses.
beforeAll(() => {
  const proto = HTMLDialogElement.prototype as unknown as Record<string, unknown>;
  proto.showModal ??= function (this: HTMLDialogElement) { this.setAttribute('open', ''); };
  proto.close ??= function (this: HTMLDialogElement) { this.removeAttribute('open'); this.dispatchEvent(new Event('close')); };
});
afterEach(() => { document.body.replaceChildren(); });

const opts = { title: 'Analyse afbreken?', text: 'Er wordt momenteel een analyse uitgevoerd.', cancel: 'Annuleren', ok: 'Analyse afbreken en doorgaan' };
const buttons = () => [...document.querySelectorAll<HTMLButtonElement>('dialog.confirm button')];
const click = (label: string) => buttons().find((b) => b.textContent === label)!.click();

test('het venster toont de tekst en precies de twee gevraagde knoppen', () => {
  void askConfirm(opts);
  const dlg = document.querySelector('dialog.confirm')!;
  expect(dlg.hasAttribute('open')).toBe(true);
  expect(dlg.textContent).toContain('Er wordt momenteel een analyse uitgevoerd.');
  expect(buttons().map((b) => b.textContent)).toEqual(['Annuleren', 'Analyse afbreken en doorgaan']);
});
test('Annuleren geeft false en ruimt het venster op', async () => {
  const answer = askConfirm(opts);
  click('Annuleren');
  expect(await answer).toBe(false);
  expect(document.querySelector('dialog')).toBeNull();
});
test('Analyse afbreken en doorgaan geeft true en ruimt het venster op', async () => {
  const answer = askConfirm(opts);
  click('Analyse afbreken en doorgaan');
  expect(await answer).toBe(true);
  expect(document.querySelector('dialog')).toBeNull();
});
test('Escape (het venster wordt door de browser geannuleerd) telt als Annuleren', async () => {
  const answer = askConfirm(opts);
  document.querySelector('dialog')!.dispatchEvent(new Event('cancel', { cancelable: true }));
  expect(await answer).toBe(false);
  expect(document.querySelector('dialog')).toBeNull();
});
test('een klik naast het venster (op de achtergrond) telt als Annuleren', async () => {
  const answer = askConfirm(opts);
  document.querySelector('dialog')!.dispatchEvent(new MouseEvent('click', { bubbles: true })); // target is the dialog itself: the backdrop
  expect(await answer).toBe(false);
});
test('de veilige knop heeft de focus, niet de knop die iets afbreekt', () => {
  void askConfirm(opts);
  expect(buttons()[0].hasAttribute('autofocus')).toBe(true);
  expect(buttons()[1].hasAttribute('autofocus')).toBe(false);
});
