import { supportsFolderWrite } from '../../output/writeFolder';
import { askConfirm } from '../confirm';
import { button, h } from '../dom';
import { icon } from '../icons';
import { discardSaved, resume, session } from '../session';
import { app, go } from '../store';
import { whenShort } from '../when';
import { plural } from '../words';

const STEP: Record<string, string> = { mensen: 'Mensen', controleren: 'Controleren' };

/** The words for what a resume did, for the notice on the screen it leads to. */
export function resumeNotice(r: { missing: number; extra: number; step: string }): string {
  const parts = [`Je sortering is hervat bij de stap ${STEP[r.step] ?? r.step}. Antwoorden, mapnamen en handmatige verplaatsingen zijn terug.`];
  if (r.missing) parts.push(`${plural(r.missing, 'bestand is', 'bestanden zijn')} niet gevonden en ${r.missing === 1 ? 'is' : 'zijn'} weggelaten.`);
  if (r.extra) parts.push(`${plural(r.extra, 'bestand in je keuze hoort', 'bestanden in je keuze horen')} niet bij deze sortering en ${r.extra === 1 ? 'is' : 'zijn'} niet meegenomen: sorteer ${r.extra === 1 ? 'dat' : 'die'} daarna apart.`);
  return parts.join(' ');
}

/** Words for a resume that did not happen. */
export function mismatchText(matched: number, total: number): string {
  return `Dit lijken andere bestanden: ${matched} van de ${total} foto’s en video’s uit je bewaarde sortering zijn gevonden. Kies dezelfde foto’s of dezelfde map. Je bewaarde sortering is niet veranderd.`;
}

/**
 * At the start page: a sorting that was saved along the way and can be carried on. The photos themselves are not kept,
 * so the person points at them again and Mapjesmaker recognises them by name, size and date.
 */
export function resumeCard(readFolder: (dir: FileSystemDirectoryHandle) => Promise<File[]>): HTMLElement | null {
  const saved = session.saved;
  if (!saved && session.unreadable) {
    return h('div', { class: 'banner warn resume', role: 'alert' }, icon('warn'),
      h('div', {}, h('p', {}, 'Er was een bewaarde sortering, maar die is beschadigd en niet meer te lezen. Het kan komen doordat de browser opslag heeft opgeruimd.'),
        h('div', { class: 'row tight' }, button('Verwijder de beschadigde sortering', async () => { await discardSaved(); go('kiezen'); }, 'btn sm'))));
  }
  if (!saved) return null;

  const problem = h('p', { class: 'resume-problem', role: 'alert' });
  const working = h('p', { class: 'muted', role: 'status' });
  const input = h('input', { type: 'file', multiple: '', accept: 'image/*,video/*,.heic,.heif', hidden: '', 'aria-label': 'Kies dezelfde foto’s en video’s opnieuw' });
  const buttons: HTMLButtonElement[] = [];
  const attempt = async (get: () => Promise<File[]>) => {
    problem.textContent = ''; buttons.forEach((b) => (b.disabled = true)); working.textContent = 'Bezig met koppelen aan je bewaarde sortering…';
    try {
      const files = await get();
      if (!files.length) return;
      const r = await resume(files);
      if (r.ok) { go(app.step, { kind: 'info', text: resumeNotice(r) }); return; }
      problem.textContent = r.reason === 'mismatch' ? mismatchText(r.matched ?? 0, r.total ?? 0)
        : r.reason === 'unreadable' ? 'De bewaarde sortering is beschadigd en kan niet hersteld worden. Je kunt haar verwijderen en opnieuw beginnen.'
        : 'Er is geen bewaarde sortering meer.';
    } catch (e) {
      if ((e as Error).name !== 'AbortError') problem.textContent = 'Hervatten lukte niet en er is niets veranderd. Probeer het nog eens.';
    } finally { working.textContent = ''; buttons.forEach((b) => (b.disabled = false)); }
  };
  input.addEventListener('change', () => { const files = [...(input.files ?? [])]; input.value = ''; void attempt(async () => files); });

  const pick = button('Kies dezelfde foto’s', () => input.click(), 'btn primary');
  const folder = supportsFolderWrite() ? button('Kies dezelfde map', () => attempt(async () => {
    const dir = await (window as never as { showDirectoryPicker(): Promise<FileSystemDirectoryHandle> }).showDirectoryPicker();
    return readFolder(dir);
  }), 'btn') : null;
  const drop = button('Bewaarde sortering verwijderen', async () => {
    if (!(await askConfirm({ title: 'Bewaarde sortering verwijderen?', text: 'Je mapindeling, handmatige verplaatsingen en overgeslagen mensen in deze sortering gaan verloren. Wat Mapjesmaker over personen heeft geleerd blijft staan, en je bestanden zelf blijven ongemoeid.', cancel: 'Annuleren', ok: 'Verwijderen' }))) return;
    await discardSaved(); go('kiezen');
  }, 'btn sm quiet');
  buttons.push(pick, ...(folder ? [folder] : []), drop);

  return h('div', { class: 'banner info resume', role: 'region', 'aria-label': 'Bewaarde sortering' }, icon('folder'),
    h('div', {},
      h('h2', {}, 'Ga verder waar je was'),
      h('p', {}, `Je had een sortering bezig: ${plural(saved.photos, 'foto', 'foto’s')}${saved.videos ? ` en ${plural(saved.videos, 'video', 'video’s')}` : ''}, bij de stap ${STEP[saved.step]}. Bewaard ${whenShort(saved.savedAt)} op dit apparaat.`),
      h('p', { class: 'muted' }, 'Kies dezelfde foto’s of dezelfde map opnieuw. Mapjesmaker herkent ze en zet je antwoorden, mapnamen en verplaatsingen terug. Je foto’s zelf worden nergens bewaard.'),
      saved.live ? h('p', { class: 'resume-live' }, 'Deze sortering staat nu open in een ander tabblad. Ga je hier verder, dan stopt dat tabblad met bewaren.') : null,
      h('div', { class: 'row tight' }, pick, folder, drop, input),
      working, problem));
}
