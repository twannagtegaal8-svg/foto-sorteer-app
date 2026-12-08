import type { Sorting } from '../history/history';
import { askConfirm, type ConfirmOptions } from './confirm';
import { batchSaved } from './saved';
import { app, continueSorting } from './store';

const RUNNING: ConfirmOptions = {
  title: 'Analyse afbreken?',
  text: 'Er wordt momenteel een analyse uitgevoerd. Als je doorgaat, wordt deze afgebroken. Weet je zeker dat je een nieuwe sortering wilt starten?',
  cancel: 'Annuleren',
  ok: 'Analyse afbreken en doorgaan',
};

const UNSAVED: ConfirmOptions = {
  title: 'Sortering sluiten?',
  text: 'Je huidige sortering wordt gesloten en is dan weg als je haar niet hebt bewaard. Je bestanden zelf blijven ongemoeid.',
  cancel: 'Annuleren',
  ok: 'Sortering sluiten en doorgaan',
};

/**
 * "Nieuwe foto’s hierbij sorteren" on an earlier sorting. A running analysis or a batch that was not saved is only dropped
 * after the person agreed; cancelling changes nothing at all.
 */
export async function continueFromEarlier(s: Sorting, ask: (o: ConfirmOptions) => Promise<boolean> = askConfirm): Promise<void> {
  if (app.ctrl && !(await ask(RUNNING))) return;
  // The analysis may have finished while the question was open: its result is then unsaved work like any other.
  if (!app.ctrl && app.result && !batchSaved() && !(await ask(UNSAVED))) return;
  continueSorting(s);
  location.hash = '#sorteren';
}
