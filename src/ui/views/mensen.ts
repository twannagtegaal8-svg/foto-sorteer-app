import { button, h } from '../dom';
import { icon } from '../icons';
import { answerGroup, nextQuestion } from '../people';
import { app, fileMap, go, rebuildEntries } from '../store';
import type { Relation } from '../../types';
import type { FaceGroup } from '../../pipeline/analyze';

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
  const samples = group.itemIds.map((id) => files.get(id)!).filter((f) => f.type.startsWith('image/')).slice(0, 4).map((f) => {
    const u = URL.createObjectURL(f); urls.push(u);
    return h('img', { src: u, alt: '', loading: 'lazy' });
  });
  const face = group.thumb
    ? h('img', { class: 'face', src: group.thumb, alt: 'Een gezicht dat vaker voorkomt' })
    : h('div', { class: 'face empty' }, icon('user', 'i', 56));
  const answer = (r: Relation) => async () => { await answerGroup(group, r, app.memory); urls.forEach(URL.revokeObjectURL); go('mensen'); };

  return h('div', {},
    h('h2', {}, 'Wie is dit?'),
    h('p', { class: 'muted' }, `Persoon ${answered + 1} van ${total}. Mapjes legt de foto’s van familie en vrienden bij elkaar.`),
    h('div', { class: 'who' }, face,
      h('div', {},
        h('p', {}, h('b', {}, `Dit gezicht komt voor in ${group.itemIds.length} ${group.itemIds.length === 1 ? 'bestand' : 'bestanden'}.`), ' Is dit familie?'),
        samples.length ? h('div', { class: 'strip', 'aria-label': 'Voorbeelden' }, ...samples) : null)),
    h('div', { class: 'choices' },
      button('Ja, familie', answer('familie'), 'btn primary'),
      button('Een vriend of vriendin', answer('vriend'), 'btn'),
      button('Geen van beide', answer('nee'), 'btn'),
      button('Weet ik niet, sla over', () => { app.skipped.add(group); urls.forEach(URL.revokeObjectURL); go('mensen'); }, 'btn')),
    button('Genoeg vragen, ga verder', () => { void finish(); }, 'btn quiet'));
}
