import { h } from './dom';

export interface ConfirmOptions { title: string; text: string; cancel: string; ok: string }

/**
 * A question with two buttons, as a real dialog (Escape or a click next to it means "cancel"). Resolves true only when the
 * person picks the second, "go ahead" button. The safe button has the focus, so pressing Enter by accident changes nothing.
 */
export function askConfirm(o: ConfirmOptions): Promise<boolean> {
  return new Promise((resolve) => {
    let settled = false;
    const finish = (answer: boolean) => {
      if (settled) return;
      settled = true;
      window.removeEventListener('hashchange', onHash);
      if (dlg.open) dlg.close();
      dlg.remove();
      resolve(answer);
    };
    const onHash = () => finish(false);
    const dlg = h('dialog', { class: 'confirm', 'aria-labelledby': 'confirm-title', 'aria-describedby': 'confirm-text' },
      h('h2', { id: 'confirm-title' }, o.title),
      h('p', { id: 'confirm-text' }, o.text),
      h('div', { class: 'row' },
        h('button', { class: 'btn', type: 'button', autofocus: '', onClick: () => finish(false) }, o.cancel),
        h('button', { class: 'btn danger', type: 'button', onClick: () => finish(true) }, o.ok)));
    dlg.addEventListener('cancel', (e) => { e.preventDefault(); finish(false); });
    dlg.addEventListener('click', (e) => { if (e.target === dlg) finish(false); }); // the backdrop belongs to the dialog itself
    window.addEventListener('hashchange', onHash);
    document.body.append(dlg);
    dlg.showModal();
  });
}
