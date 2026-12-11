import { h, mount } from './dom';
import { icon } from './icons';
import { app, emit, onChange, STEPS } from './store';
import { stepKiezen } from './views/kiezen';
import { stepBezig } from './views/bezig';
import { stepMensen } from './views/mensen';
import { stepControleren } from './views/controleren';
import { stepOpslaan } from './views/opslaan';
import { peopleTab } from './views/peopleTab';
import { personPage } from './views/persoon';
import { duelBack, duelPage } from './views/duel';
import { infoTab } from './views/infoTab';
import { eerderTab } from './views/eerder';
import { batchSaved } from './saved';
import { initSession, onSessionChange, session } from './session';
import { saveStatus } from './saveStatus';
import { diagnoseButton } from './diagnose';
import { contactEnabled, contactTab } from './views/contactTab';
import { plural } from './words';

type Route = 'sorteren' | 'eerder' | 'mensen' | 'info' | 'contact' | 'duel';
const ROUTES: Route[] = ['eerder', 'mensen', 'info', 'contact', 'duel'];
/** The main menu: route, label and what the number behind it counts (one, more). */
const TABS: [Route, string, [string, string]?][] = [['sorteren', 'Sorteren'], ['eerder', 'Eerder', ['sortering', 'sorteringen']], ['mensen', 'Mensen', ['persoon', 'personen']], ['info', 'Uitleg']];
/** The picture in front of each menu item: only shown in the bar under the thumb on a phone. */
const TAB_ICON: Partial<Record<Route, string>> = { sorteren: 'layers', eerder: 'history', mensen: 'users', info: 'help' };
const brandMark = () => h('span', { class: 'brand-mark', 'aria-hidden': 'true' }, icon('folderFill', 'i', 18));
/** The page for an address; Contact only exists once the form works, so its address leads to the start page until then. The page of one person lives at #mensen/<id>. */
export const routeFor = (hash: string, contactOn: boolean): Route =>
  ROUTES.find((r) => (hash === `#${r}` || (r === 'mensen' && hash.startsWith('#mensen/'))) && (r !== 'contact' || contactOn)) ?? 'sorteren';
const route = (): Route => routeFor(location.hash, contactEnabled());
/** Which menu item is lit: the duel belongs to the place it was started from (a person, or the folders). */
export const activeTab = (r: Route, duelBack: string | null): Route => (r !== 'duel' ? r : duelBack?.startsWith('#mensen') ? 'mensen' : 'sorteren');
const personId = () => (location.hash.startsWith('#mensen/') ? decodeURIComponent(location.hash.slice('#mensen/'.length)) : null);

function stepper(): HTMLElement {
  const now = STEPS.findIndex((s) => s.id === app.step);
  const list = h('ol', { class: 'steps', 'aria-label': 'Voortgang' }, ...STEPS.map((s, i) =>
    h('li', { class: i < now ? 'done' : i === now ? 'now' : '', ...(i === now ? { 'aria-current': 'step' } : {}) }, s.label)));
  return list;
}

/** On a phone the step bar scrolls sideways: bring the current step into view (only possible once it is on the page). */
function showCurrentStep(root: HTMLElement) {
  const list = root.querySelector<HTMLElement>('.steps');
  const cur = list?.querySelector<HTMLElement>('[aria-current]');
  if (list && cur && list.scrollWidth > list.clientWidth) list.scrollLeft = cur.offsetLeft - list.clientWidth / 2 + cur.offsetWidth / 2;
}

export function banner(kind: 'info' | 'warn' | 'error', text: string, ...actions: HTMLElement[]): HTMLElement {
  return h('div', { class: `banner ${kind}`, role: kind === 'info' ? 'status' : 'alert' },
    icon(kind === 'info' ? 'info' : 'warn'), h('p', {}, text), ...actions);
}

export function startApp(root: HTMLElement) {
  // Ask the browser not to clear what Mapjesmaker has learned when the disk fills up.
  void navigator.storage?.persist?.().catch(() => undefined);
  // Closing the tab with a sorting nobody saved yet loses it: ask first.
  // Work that is saved along the way survives closing; only changes that could not be saved (yet) are lost.
  initSession();
  window.addEventListener('beforeunload', (ev) => {
    if (app.result && app.entries.length && (app.step === 'controleren' || app.step === 'opslaan') && !batchSaved() && session.status.kind !== 'saved') { ev.preventDefault(); ev.returnValue = ''; }
  });
  let shownSaved = '';
  onSessionChange(() => { // the start page shows what can be resumed: redraw it when that is found or changes
    const key = session.saved ? `${session.saved.savedAt}|${session.saved.live}` : session.unreadable ?? '';
    if (key !== shownSaved && app.step === 'kiezen' && !app.result) { shownSaved = key; emit(); } else shownSaved = key;
  });
  const main = h('div', { class: 'panel', id: 'main', tabindex: '-1' });
  // The tabs stay in place between screens, so the line under them can slide to the one you picked.
  const tabs = TABS.map(([id, label]) => h('a', { class: 'tab', href: `#${id}` }, label));
  const line = h('i', { class: 'tab-line', 'aria-hidden': 'true' });
  const tabsNav = h('nav', { class: 'tabs', 'aria-label': 'Hoofdmenu' }, ...tabs, line);
  const underline = () => {
    const cur = tabsNav.querySelector<HTMLElement>('[aria-current]');
    line.style.width = cur ? `${cur.offsetWidth}px` : '0';
    if (cur) line.style.translate = `${cur.offsetLeft}px 0`;
    if (cur?.offsetWidth) requestAnimationFrame(() => line.classList.add('ready')); // no slide on the very first paint
  };
  const sizes = new ResizeObserver(underline);
  [tabsNav, ...tabs].forEach((el) => sizes.observe(el));
  const top = h('header', { class: 'top' }, h('div', { class: 'top-in' },
    h('a', { class: 'brand', href: '#sorteren' }, brandMark(), 'Mapjesmaker'), tabsNav));
  const foot = h('footer', { class: 'foot' }, h('div', { class: 'foot-in' },
    h('div', {},
      h('p', { class: 'brand' }, brandMark(), 'Mapjesmaker'),
      h('p', {}, 'Je foto’s en video’s verlaten dit apparaat niet. Mapjesmaker werkt volledig in je browser.')),
    h('nav', { 'aria-label': 'Onderaan' },
      ...[...TABS.map(([id, label]) => [id, label]), ...(contactEnabled() ? [['contact', 'Contact']] : [])].map(([id, label]) => h('a', { href: `#${id}` }, label)))));
  // A photo dropped next to the drop area would make the browser open it and throw the sorting away.
  for (const type of ['dragover', 'drop']) window.addEventListener(type, (e) => { if ((e as DragEvent).dataTransfer?.types.includes('Files')) e.preventDefault(); });
  mount(root, top, h('div', { class: 'wrap' }, main), foot);

  /** Everything that goes on the page for a route. */
  async function build(r: Route): Promise<HTMLElement[]> {
    if (r === 'eerder') return [await eerderTab()];
    if (r === 'mensen') return [personId() ? await personPage(personId()!) : await peopleTab()];
    if (r === 'info') return [infoTab()];
    if (r === 'duel') return [await duelPage()];
    if (r === 'contact') return [contactTab()];
    // The step bar only helps once there is something to do, so the start page goes without it.
    const lead = [...(app.step === 'kiezen' ? [] : [stepper(), saveEl]), ...(app.notice ? [banner(app.notice.kind, app.notice.text, ...(app.notice.kind === 'error' ? [diagnoseButton()] : []))] : [])];
    if (app.step === 'kiezen') return [await stepKiezen(lead)]; // the start page shows these inside its dark top band
    const view = { bezig: stepBezig, mensen: stepMensen, controleren: stepControleren, opslaan: stepOpslaan }[app.step];
    return [...lead, await view()];
  }

  const saveEl = saveStatus();
  let token = 0;
  let lastScreen = '';
  async function render() {
    const my = ++token;
    const r = route();
    const peopleCount = await app.memory.count().catch(() => 0);
    const earlier = await app.history.list().catch(() => []);
    if (my !== token) return;
    const screen = r === 'sorteren' ? `sorteren:${app.step}` : r === 'mensen' && personId() ? `mensen/${personId()}` : r;
    const counts: Partial<Record<Route, number>> = { eerder: earlier.length, mensen: peopleCount };
    TABS.forEach(([id, label, what], i) => {
      if (activeTab(r, duelBack()) === id) tabs[i].setAttribute('aria-current', 'page'); else tabs[i].removeAttribute('aria-current');
      const n = counts[id];
      tabs[i].replaceChildren(icon(TAB_ICON[id] ?? 'folder'), h('span', { class: 'tab-label' }, label), ...(n && what ? [h('span', { class: 'count', 'aria-label': plural(n, ...what) }, String(n))] : []));
    });
    underline();
    const nodes = await build(r);
    if (my !== token) return; // a newer screen was asked for while this one was being built: leave it to that one
    const fresh = screen !== lastScreen;
    lastScreen = screen;
    if (!fresh) main.classList.remove('enter'); // a change on the same screen should not replay the entrance
    mount(main, ...nodes);
    if (fresh) { window.scrollTo(0, 0); main.classList.remove('enter'); void main.offsetWidth; main.classList.add('enter'); }
    showCurrentStep(main);
    document.title = `${{ sorteren: 'Sorteren', eerder: 'Eerder', mensen: 'Mensen', info: 'Uitleg', contact: 'Contact', duel: 'Foto-duel' }[r]} · Mapjesmaker`;
  }
  onChange(render);
  window.addEventListener('hashchange', () => { render(); });
  emit();
}
