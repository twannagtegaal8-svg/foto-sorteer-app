import { ensurePlaces, nearestPlace, placeLabel, searchPlaces } from '../../places/lookup';
import type { Home, Place } from '../../types';
import { button, h } from '../dom';
import { icon } from '../icons';
import { app, chooseHome, emit } from '../store';

/** A small search box: type a town, tap it in the list. Used where the person says where they live. */
export function homePicker(onPick: (home: Home) => Promise<void>): HTMLElement {
  const input = h('input', { type: 'search', placeholder: 'Typ je woonplaats', autocomplete: 'off', 'aria-label': 'Je woonplaats', enterkeyhint: 'search' });
  const results = h('ul', { class: 'picks', 'aria-label': 'Gevonden plaatsen' });
  const show = (found: Place[], typed: boolean) => {
    results.replaceChildren(...(found.length
      ? found.map((p) => h('li', {}, button(placeLabel(p), () => { void onPick({ name: p.name, lat: p.lat, lon: p.lon }); }, 'btn')))
      : typed ? [h('li', { class: 'muted' }, 'Geen plaats gevonden. Probeer een andere spelling of een grotere plaats in de buurt.')] : []));
  };
  input.addEventListener('input', async () => {
    await ensurePlaces();
    show(searchPlaces(input.value), input.value.trim().length >= 2);
  });
  return h('div', { class: 'picker' }, input, results);
}

/**
 * Shown while checking the folders, until the person has said where they live. Holiday folders are the photos taken far
 * from home, so a wrong guess (a batch with only holiday photos) would hide them.
 */
export function homeCard(): HTMLElement | null {
  const r = app.result;
  if (!r || !r.home || r.homeKnown) return null;
  const guess = nearestPlace(r.home);
  const where = guess ? placeLabel(guess) : 'de plek waar de meeste foto’s zijn gemaakt';
  const confirm = async () => { await chooseHome({ name: guess?.name ?? 'Thuis', lat: r.home!.lat, lon: r.home!.lon }); emit(); };
  const picker = homePicker(async (home) => { await chooseHome(home); emit(); });
  picker.hidden = true;
  const other = button('Nee, ik woon ergens anders', () => { picker.hidden = false; other.hidden = true; picker.querySelector('input')?.focus(); }, 'btn sm');
  return h('div', { class: 'suggest home', role: 'status' }, icon('info'),
    h('div', { class: 'grow' },
      h('p', {}, h('b', {}, `Woon je bij ${where}?`), ' Foto’s die ver van je woonplaats zijn genomen, komen in een vakantiemap. Mapjesmaker onthoudt je antwoord.'),
      picker),
    button('Ja, klopt', () => { void confirm(); }, 'btn sm primary'), other);
}
