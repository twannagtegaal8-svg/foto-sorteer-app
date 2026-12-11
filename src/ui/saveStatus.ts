import { button, h } from './dom';
import { icon } from './icons';
import { claimHere, onSessionChange, retrySave, session } from './session';
import { app } from './store';

const clock = (ms: number) => new Date(ms).toLocaleTimeString('nl-NL', { hour: '2-digit', minute: '2-digit' });

/**
 * One line that says whether the sorting on screen is saved on this device. It redraws itself when that changes,
 * so a save never makes the screen itself redraw.
 */
export function saveStatus(): HTMLElement {
  const el = h('div', { class: 'savestate' });
  const paint = () => {
    const s = session.status;
    const busy = !!app.result && (app.step === 'mensen' || app.step === 'controleren' || app.step === 'opslaan');
    el.hidden = !busy || s.kind === 'none';
    el.className = `savestate ${s.kind}`;
    el.removeAttribute('role');
    if (el.hidden) { el.replaceChildren(); return; }
    if (s.kind === 'saved') el.replaceChildren(icon('check', 'i', 16), h('span', {}, `Bewaard op dit apparaat om ${clock(s.at)}. Na vernieuwen ga je verder door je foto’s opnieuw te kiezen.`));
    else if (s.kind === 'pending') el.replaceChildren(h('span', {}, 'Wijzigingen worden bewaard…'));
    else if (s.kind === 'error') {
      el.setAttribute('role', 'alert');
      el.replaceChildren(icon('warn', 'i', 16), h('span', {}, `${s.message} Zolang dit zo is, raak je je werk kwijt als je deze pagina sluit of vernieuwt.`), button('Opnieuw proberen', () => { void retrySave(); }, 'btn sm'));
    } else if (s.kind === 'conflict') {
      el.setAttribute('role', 'alert');
      el.replaceChildren(icon('warn', 'i', 16),
        h('span', {}, s.why === 'live'
          ? 'Deze sortering is ook open in een ander tabblad. Wijzigingen hier worden niet bewaard, zodat die twee elkaar niet overschrijven.'
          : 'De bewaarde sortering is in een ander tabblad vervangen. Wijzigingen hier worden niet bewaard.'),
        button('Hier verder gaan', () => { void claimHere(); }, 'btn sm'));
    }
  };
  onSessionChange(paint);
  paint();
  return el;
}
