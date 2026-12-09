import { button, h } from '../dom';
import { icon } from '../icons';
import { answerGroup, answerMany, groupPeers, nextQuestion } from '../people';
import { app, fileMap, go, rebuildEntries } from '../store';
import { heicFallback } from '../thumbs';
import type { Relation } from '../../types';
import { kindOf, type FaceGroup } from '../../pipeline/analyze';
import { plural } from '../words';

async function finish() {
  await rebuildEntries();
  go('controleren');
}

export async function stepMensen(): Promise<HTMLElement> {
  const result = app.result!;
  const group: FaceGroup | null = nextQuestion(result.faceGroups, app.skipped);
  if (!group) {
    await finish();
    return h('div', {});
  }
  const total = result.faceGroups.filter((g) => !g.known).length;
  const remaining = result.faceGroups.filter((g) => !g.known && !app.skipped.has(g)).length;
  const answered = total - remaining;

  const files = fileMap();
  const urls: string[] = [];
  const samples = group.itemIds.map((id) => files.get(id)!).filter((f) => kindOf(f) === 'photo').slice(0, 4).map((f) => {
    const u = URL.createObjectURL(f); urls.push(u);
    const img = h('img', { src: u, alt: '', loading: 'lazy' });
    heicFallback(img, f, (x) => urls.push(x));
    return img;
  });
  const face = group.thumb
    ? h('img', { class: 'face', src: group.thumb, alt: 'Een gezicht dat vaker voorkomt' })
    : h('div', { class: 'face empty' }, icon('user', 'i', 56));
  const name = h('input', { class: 'who-name', type: 'text', maxlength: '60', placeholder: 'Naam, bijvoorbeeld Oma (hoeft niet)', 'aria-label': 'Naam van deze persoon (hoeft niet)' });
  const answer = (r: Relation) => async () => { await answerGroup(group, r, app.memory, name.value); urls.forEach(URL.revokeObjectURL); go('mensen'); };
  const peers = groupPeers(group, result.faceGroups, app.skipped);
  const everyone = (r: Relation) => async () => {
    await answerMany([group, ...peers], r, app.memory); urls.forEach(URL.revokeObjectURL); go('mensen');
  };

  return h('div', { class: 'page' },
    h('h1', {}, 'Wie is dit?'),
    h('p', { class: 'muted' }, `Persoon ${answered + 1} van ${total}. Mapjesmaker legt de foto’s van familie en vrienden bij elkaar.`),
    h('div', { class: 'who' }, face,
      h('div', {},
        h('p', {}, h('b', {}, `Dit gezicht komt voor in ${plural(group.itemIds.length, 'bestand', 'bestanden')}.`), ' Is dit familie, een vriend, of ben jij dit?'),
        samples.length ? h('div', { class: 'strip', 'aria-label': 'Voorbeelden' }, ...samples) : null,
        name)),
    h('div', { class: 'choices' },
      button('Ja, familie', answer('familie'), 'btn primary'),
      button('Een vriend of vriendin', answer('vriend'), 'btn'),
      button('Dit ben ik', answer('ik'), 'btn'),
      button('Geen van beide', answer('nee'), 'btn'),
      button('Weet ik niet, sla over', () => { app.skipped.add(group); urls.forEach(URL.revokeObjectURL); go('mensen'); }, 'btn')),
    peers.length
      ? h('div', { class: 'choices' },
        h('p', { class: 'muted', style: 'width:100%;margin:.2rem 0' }, peers.length === 1 ? 'Groepsfoto: er staat nog 1 andere persoon op die je nog niet kent.' : `Groepsfoto: er staan nog ${peers.length} andere mensen op die je nog niet kent.`),
        button(`Iedereen op deze foto is familie (${peers.length + 1})`, everyone('familie'), 'btn'),
        button(`Iedereen op deze foto is vriend (${peers.length + 1})`, everyone('vriend'), 'btn'))
      : null,
    button('Genoeg vragen, ga verder', () => { void finish(); }, 'btn quiet'));
}
