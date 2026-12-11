import type { PersonRecord, Relation } from '../../types';
import { askConfirm } from '../confirm';
import { button, h } from '../dom';
import { icon } from '../icons';
import { app, chooseHome, emit, rebuildEntries } from '../store';
import { banner } from '../shell';
import { storageBlocked } from '../../people/keep';
import { ensurePlaces } from '../../places/lookup';
import { homePicker } from './homeCard';
import { clearCache } from '../../pipeline/cache';
import { plural } from '../words';
import { folderChanges } from '../correction';
import { discardSaved } from '../session';
import { itemsOfPerson } from '../../people/timeline';

const LABELS: [Relation, string][] = [['familie', 'Familie'], ['vriend', 'Vriend'], ['ik', 'Ik'], ['nee', 'Geen familie']];

export async function peopleTab(): Promise<HTMLElement> {
  await ensurePlaces();
  const people = await app.memory.load();
  const home = await app.memory.loadHome();
  const folders = await app.memory.loadCategories();
  const kept = await navigator.storage?.persisted?.().catch(() => false);
  const afterChange = async (what = 'Je hebt iemand aangepast.') => {
    if (app.result && (app.step === 'controleren' || app.step === 'opslaan')) {
      const base = app.entries;
      await rebuildEntries();
      app.step = 'controleren';
      const n = folderChanges(base, app.entries);
      app.notice = { kind: 'info', text: `${what} ${n ? `${plural(n, 'bestand staat', 'bestanden staan')} nu in een andere map.` : 'Er is geen enkel bestand van map veranderd.'} Je mapnamen en handmatige verplaatsingen zijn bewaard.` };
    }
    emit();
  };

  const memFile = h('input', { type: 'file', accept: 'application/json,.json', hidden: '', 'aria-label': 'Kies een geheugenbestand' });
  const memMsg = h('p', { role: 'status', class: 'muted' });
  memFile.addEventListener('change', async () => {
    const f = memFile.files?.[0]; if (!f) return;
    try { await app.memory.importJson(await f.text()); await afterChange('Je hebt een geheugenbestand geladen.'); }
    catch (e) { memMsg.textContent = (e as Error).message; }
  });
  const exportMem = async () => {
    const url = URL.createObjectURL(new Blob([await app.memory.exportJson()], { type: 'application/json' }));
    h('a', { href: url, download: 'mapjesmaker-geheugen.json' }).click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const nameInput = h('input', { type: 'text', placeholder: 'Nieuwe map', required: '', 'aria-label': 'Naam van een nieuwe map' });
  const addForm = h('form', { class: 'row' }, nameInput, h('button', { class: 'btn', type: 'submit' }, 'Map toevoegen'));
  addForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    const n = nameInput.value.trim();
    if (!n) return;
    await app.memory.addCategory(n);
    emit();
  });

  /** Their name (or an invitation to give one) and the way to their page: photos on a timeline and one zip. */
  const personLink = (p: PersonRecord) => {
    const n = app.result ? itemsOfPerson(app.result, p.id, app.removed).length : 0;
    return h('a', { class: 'pname', href: `#mensen/${encodeURIComponent(p.id)}` },
      h('b', {}, p.name || 'Naam geven'),
      h('span', { class: 'muted' }, n ? `${plural(n, 'bestand', 'bestanden')} in deze sortering. Bekijk en bewaar` : 'Naam en foto’s'));
  };
  const card = (p: PersonRecord) => h('li', { class: 'pcard' },
    p.thumb ? h('img', { class: 'face', src: p.thumb, alt: 'Gezicht van een herkende persoon' }) : h('div', { class: 'face empty' }, icon('user', 'i', 40)),
    personLink(p),
    h('div', { class: 'seg', role: 'group', 'aria-label': 'Relatie' }, ...LABELS.map(([r, l]) =>
      h('button', { type: 'button', 'aria-pressed': String(p.relation === r), onClick: async () => { await app.memory.setRelation(p.id, r); await afterChange(); } }, l))),
    button('Vergeet deze persoon', async () => {
      const text = `Mapjesmaker weet daarna niet meer wie dit is${p.name ? ' en vergeet ook de naam' : ''}. Je foto’s blijven gewoon staan.`;
      if (!(await askConfirm({ title: `${p.name ?? 'Deze persoon'} vergeten?`, text, cancel: 'Annuleren', ok: 'Vergeten' }))) return;
      await app.memory.remove(p.id); await afterChange();
    }, 'btn sm quiet'));

  const cacheMsg = h('p', { role: 'status', class: 'muted' });
  const wipe = button('Wis het fotogeheugen', async () => {
    try {
      await clearCache(); await discardSaved(); // the saved sorting holds face features and previews too
      cacheMsg.textContent = app.result ? 'Gewist, ook de bewaarde sorteerstatus. De sortering die nu open staat wordt weer bewaard zodra je iets wijzigt.' : 'Gewist, ook een bewaarde sortering. Een volgende keer bekijkt Mapjesmaker je foto’s opnieuw.';
    }
    catch { cacheMsg.textContent = 'Wissen lukte niet. Wis anders de sitegegevens in de instellingen van je browser.'; }
  }, 'btn');
  wipe.disabled = app.step === 'bezig'; // a running analysis would just write it again

  const card_ = (title: string, ...children: Parameters<typeof h>[2][]) => h('section', { class: 'card' }, h('h2', {}, title), ...children);
  return h('div', { class: 'page tabpage' },
    h('h1', {}, 'Mensen en geheugen'),
    h('p', { class: 'lead' }, 'Wat Mapjesmaker onthoudt staat alleen in deze browser. Hier zie je het, pas je het aan en wis je het.'),
    storageBlocked() ? banner('warn', 'Deze browser laat Mapjesmaker niets bewaren (bijvoorbeeld in een privévenster). Wat je over mensen en mappen invult, is weg als je de website sluit.') : null,
    people.length
      ? card_('Mensen die Mapjesmaker kent',
          h('p', { class: 'muted' }, 'Pas het aan als iets niet klopt. Bij de volgende foto’s gebruikt Mapjesmaker de nieuwe keuze.'),
          h('ul', { class: 'people' }, ...people.map(card)))
      : h('section', { class: 'card empty' }, icon('user'),
          h('h2', {}, 'Mapjesmaker kent nog niemand'),
          h('p', { class: 'muted' }, 'Zodra je foto’s sorteert, vraagt Mapjesmaker één keer per persoon of het familie is. Je antwoorden komen hier te staan.'),
          h('a', { class: 'btn primary', href: '#sorteren' }, 'Foto’s sorteren')),
    h('h2', { class: 'group' }, 'Wat Mapjesmaker van je weet'),
    h('div', { class: 'cards natural' },
      card_('Je woonplaats',
        h('p', { class: 'muted' }, home
          ? `Je woont bij ${home.name}. Foto’s die ver hiervandaan zijn genomen, komen in een vakantiemap.`
          : 'Nog niet ingesteld. Mapjesmaker vraagt het je bij de volgende sortering, of je kunt het hier alvast kiezen.'),
        homePicker(async (h) => { await chooseHome(h); await afterChange('Je hebt je woonplaats aangepast.'); }),
        home ? h('div', { class: 'row' }, button('Vergeet mijn woonplaats', async () => { await app.memory.clearHome(); emit(); }, 'btn sm quiet')) : null),
      card_('Geleerde mappen',
        h('p', { class: 'muted' }, 'Verplaats je foto’s naar een eigen map, dan onthoudt Mapjesmaker hoe die foto’s eruitzien. Een volgende keer zet Mapjesmaker gelijkende foto’s er zelf in.'),
        folders.length
          ? h('ul', { class: 'learned' }, ...folders.map((c) => h('li', {},
              icon('folderFill'), h('span', { class: 'nm' }, c.name),
              h('span', { class: 'muted' }, c.examples.length ? plural(c.examples.length, 'voorbeeld', 'voorbeelden') : 'nog geen voorbeelden'),
              button('Vergeet', async () => { await app.memory.removeCategory(c.name); emit(); }, 'btn sm quiet'))))
          : h('p', { class: 'muted' }, 'Nog niets geleerd.'),
        addForm)),
    h('details', { class: 'manage' }, h('summary', {}, h('h2', { class: 'group' }, 'Geheugen beheren')),
      h('div', { class: 'cards natural' },
      card_('Fotogeheugen',
        h('p', { class: 'muted' }, 'Om een volgende keer sneller te zijn onthoudt Mapjesmaker per foto wat erop staat: het onderwerp en kenmerken van de gezichten, ook van mensen die geen familie zijn. Niet de foto’s zelf.'),
        h('div', { class: 'row' }, wipe),
        cacheMsg),
      card_('Geheugen meenemen',
        h('p', { class: 'muted' }, 'Op een ander apparaat of in een andere browser begin je opnieuw. Sla het geheugen op als bestand en laad het daar in.'),
        h('p', { class: 'muted' }, kept ? 'Je browser bewaart dit zonder het automatisch op te ruimen.' : 'Een browser kan opgeslagen gegevens opruimen als de schijf vol raakt. Bewaar het geheugen daarom ook als bestand.'),
        h('div', { class: 'row' }, button('Geheugen bewaren als bestand', exportMem, 'btn'), button('Geheugen laden uit bestand', () => memFile.click(), 'btn')),
        memMsg, memFile))));
}
