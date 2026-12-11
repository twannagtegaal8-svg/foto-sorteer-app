import { button, h } from '../dom';
import { icon } from '../icons';
import { groupPeers, nextQuestion } from '../people';
import { answerStep, answerSteps, backOnePerson, earlierAnswer, finishAnswering, pendingRevisit, restoreUndone, skipStep } from '../correction';
import { app, fileMap, go } from '../store';
import { heicFallback } from '../thumbs';
import type { Relation } from '../../types';
import { kindOf, type FaceGroup } from '../../pipeline/analyze';
import { plural } from '../words';

const finish = finishAnswering;
const LABEL: Record<Relation, string> = { familie: 'Ja, familie', vriend: 'Een vriend of vriendin', ik: 'Dit ben ik', nee: 'Geen van beide' };

export async function stepMensen(): Promise<HTMLElement> {
  const result = app.result!;
  const group: FaceGroup | null = pendingRevisit()?.group ?? nextQuestion(result.faceGroups, app.skipped);
  if (!group) {
    await finish();
    return h('div', {});
  }
  const back = earlierAnswer(group);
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
  const name = h('input', { class: 'who-name', type: 'text', maxlength: '60', placeholder: 'Naam, bijvoorbeeld Oma (hoeft niet)', 'aria-label': 'Naam van deze persoon (hoeft niet)', value: back?.name ?? '' });
  const problem = h('p', { class: 'who-problem', role: 'alert' });
  const done = () => { urls.forEach(URL.revokeObjectURL); go('mensen'); };
  /** Run a step; if saving fails nothing has changed, so say that and let the person try again. */
  const attempt = (step: () => Promise<void>, then = done) => async () => {
    problem.textContent = '';
    try { await step(); } catch { problem.textContent = 'Dit lukte niet en er is niets veranderd. Probeer het nog eens.'; return; }
    then();
  };
  const answer = (r: Relation) => attempt(() => answerStep(group, r, name.value));
  const many = (back?.groups.length ?? 0) > 1;
  const peers = groupPeers(group, result.faceGroups, app.skipped);
  const everyone = (r: Relation) => attempt(() => answerSteps([group, ...peers], r));
  const choice = (r: Relation, primary = false) => {
    const b = button(LABEL[r], answer(r), primary ? 'btn primary' : 'btn');
    if (back?.relation === r && !many) { b.classList.add('chosen'); b.setAttribute('aria-pressed', 'true'); }
    return b;
  };
  const previous = app.answers.length
    ? button('Vorige persoon', attempt(async () => { await backOnePerson('mensen'); }), 'btn sm quiet prev')
    : null;
  if (previous) previous.prepend(icon('prev', 'i', 16));

  return h('div', { class: 'page' },
    previous,
    h('h1', {}, 'Wie is dit?'),
    back
      ? h('p', { class: 'revisit', role: 'status' }, back.relation
        ? `Je past je vorige antwoord aan: ${LABEL[back.relation].toLowerCase()}. Kies het goede antwoord. Je mapnamen en handmatige verplaatsingen blijven bewaard.`
        : 'Je had deze persoon overgeslagen. Kies nu een antwoord, of sla opnieuw over.')
      : null,
    h('p', { class: 'muted' }, `Persoon ${answered + 1} van ${total}. Mapjesmaker legt de foto’s van familie en vrienden bij elkaar.`),
    h('div', { class: 'who' }, face,
      h('div', {},
        h('p', {}, h('b', {}, `Dit gezicht komt voor in ${plural(group.itemIds.length, 'bestand', 'bestanden')}.`), ' Is dit familie, een vriend, of ben jij dit?'),
        samples.length ? h('div', { class: 'strip', 'aria-label': 'Voorbeelden' }, ...samples) : null,
        name)),
    h('div', { class: 'choices' },
      choice('familie', !back), choice('vriend'), choice('ik'), choice('nee'),
      button('Weet ik niet, sla over', () => { skipStep(group); done(); }, 'btn')),
    problem,
    peers.length
      ? h('div', { class: 'choices' },
        h('p', { class: 'muted', style: 'width:100%;margin:.2rem 0' }, peers.length === 1 ? 'Groepsfoto: er staat nog 1 andere persoon op die je nog niet kent.' : `Groepsfoto: er staan nog ${peers.length} andere mensen op die je nog niet kent.`),
        button(`Iedereen op deze foto is familie (${peers.length + 1})`, everyone('familie'), many && back?.relation === 'familie' ? 'btn chosen' : 'btn'),
        button(`Iedereen op deze foto is vriend (${peers.length + 1})`, everyone('vriend'), many && back?.relation === 'vriend' ? 'btn chosen' : 'btn'))
      : null,
    app.correctionBase
      ? button('Laat het zoals het was', attempt(async () => { await restoreUndone(); await finish(); }, () => urls.forEach(URL.revokeObjectURL)), 'btn')
      : button('Genoeg vragen, ga verder', () => { void finish(); }, 'btn'));
}
