import { isPhone } from '../ai/pool';
import { buildReport } from '../diagnose/report';
import { supportsFolderWrite } from '../output/writeFolder';
import { button, h } from './dom';
import { app } from './store';

export const currentReport = () => buildReport({
  userAgent: navigator.userAgent, phone: isPhone(), folderWrite: supportsFolderWrite(),
  step: app.step, files: app.files.length || app.result?.items.length || 0,
  warnings: app.result?.warnings ?? null, error: app.lastError,
});

/** Copies the report; false when the browser refuses, so the caller can show the text instead. */
export async function copyDiagnose(): Promise<boolean> {
  try { await navigator.clipboard.writeText(currentReport()); return true; } catch { return false; }
}

/** A button that copies the report, and shows it in a box to copy by hand when the browser does not allow that. */
export function diagnoseButton(cls = 'btn sm'): HTMLElement {
  const note = h('p', { role: 'status', class: 'muted' });
  const box = h('textarea', { class: 'diag', readonly: '', rows: '8', 'aria-label': 'Diagnose om te kopiëren' });
  box.hidden = true;
  const b = button('Kopieer diagnose', async () => {
    if (await copyDiagnose()) { note.textContent = 'Gekopieerd. Plak het in je bericht aan ons. Er staan geen foto’s of bestandsnamen in.'; box.hidden = true; return; }
    box.value = currentReport(); box.hidden = false; box.select();
    note.textContent = 'Kopiëren lukte niet. Kopieer de tekst hieronder zelf.';
  }, cls);
  return h('div', { class: 'diag-wrap' }, b, note, box);
}
