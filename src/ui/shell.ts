import { h, mount } from './dom';
import { icon } from './icons';
import { app, emit, onChange, STEPS } from './store';
import { stepKiezen } from './views/kiezen';
import { stepBezig } from './views/bezig';
import { stepMensen } from './views/mensen';
import { stepControleren } from './views/controleren';
import { stepOpslaan } from './views/opslaan';
import { peopleTab } from './views/peopleTab';
import { infoTab } from './views/infoTab';
import { eerderTab } from './views/eerder';
import { batchSaved } from './saved';
import { contactEnabled, contactTab } from './views/contactTab';

type Route = 'sorteren' | 'eerder' | 'mensen' | 'info' | 'contact';
const ROUTES: Route[] = ['eerder', 'mensen', 'info', 'contact'];
/** The main menu: route, label and what the number behind it counts. */
const TABS: [Route, string, string?][] = [['sorteren', 'Sorteren'], ['eerder', 'Eerder', 'sorteringen'], ['mensen', 'Mensen', 'personen'], ['info', 'Uitleg']];
const route = (): Route => ROUTES.find((r) => location.hash === `#${r}`) ?? 'sorteren';

function stepper(): HTMLElement {
  const now = STEPS.findIndex((s) => s.id === app.step);
  const list = h('ol', { class: 'steps', 'aria-label': 'Voortgang' }, ...STEPS.map((s, i) =>
    h('li', { class: i < now ? 'done' : i === now ? 'now' : '', ...(i === now ? { 'aria-current': 'step' } : {}) }, s.label)));
  // On a phone the row scrolls sideways: bring the current step into view.
  requestAnimationFrame(() => { const cur = list.querySelector<HTMLElement>('[aria-current]'); if (cur && list.scrollWidth > list.clientWidth) list.scrollLeft = cur.offsetLeft - list.clientWidth / 2 + cur.offsetWidth / 2; });
  return list;
}

export function banner(kind: 'info' | 'warn' | 'error', text: string): HTMLElement {
  return h('div', { class: `banner ${kind}`, role: kind === 'info' ? 'status' : 'alert' },
    icon(kind === 'info' ? 'info' : 'warn'), h('p', {}, text));
}

export function startApp(root: HTMLElement) {
  // Ask the browser not to clear what Mapjesmaker has learned when the disk fills up.
  void navigator.storage?.persist?.().catch(() => undefined);
  // Closing the tab with a sorting nobody saved yet loses it: ask first.
  window.addEventListener('beforeunload', (ev) => {
    if (app.result && app.entries.length && (app.step === 'controleren' || app.step === 'opslaan') && !batchSaved()) { ev.preventDefault(); ev.returnValue = ''; }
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
    h('a', { class: 'brand', href: '#sorteren' }, icon('folderFill', 'i', 22), 'Mapjesmaker'), tabsNav));
  const foot = h('footer', {}, 'Je foto’s en video’s verlaten dit apparaat niet. Mapjesmaker werkt volledig in je browser.',
    contactEnabled() ? h('a', { class: 'foot-link', href: '#contact' }, 'Contact') : null);
  mount(root, top, h('div', { class: 'wrap' }, main), foot);

  let token = 0;
  let lastScreen = '';
  async function render() {
    const my = ++token;
    const r = route();
    const people = await app.memory.load().catch(() => []);
    const earlier = await app.history.list().catch(() => []);
    if (my !== token) return;
    const screen = r === 'sorteren' ? `sorteren:${app.step}` : r;
    const fresh = screen !== lastScreen;
    lastScreen = screen;
    const counts: Partial<Record<Route, number>> = { eerder: earlier.length, mensen: people.length };
    TABS.forEach(([id, label, what], i) => {
      if (r === id) tabs[i].setAttribute('aria-current', 'page'); else tabs[i].removeAttribute('aria-current');
      const n = counts[id];
      tabs[i].replaceChildren(label, ...(n ? [h('span', { class: 'count', 'aria-label': `${n} ${what}` }, String(n))] : []));
    });
    underline();
    if (!fresh) main.classList.remove('enter'); // a change on the same screen should not replay the entrance
    if (r === 'eerder') mount(main, await eerderTab());
    else if (r === 'mensen') mount(main, await peopleTab());
    else if (r === 'info') mount(main, infoTab());
    else if (r === 'contact') mount(main, contactTab());
    else {
      // The step bar only helps once there is something to do, so the start page goes without it.
      const lead = [...(app.step === 'kiezen' ? [] : [stepper()]), ...(app.notice ? [banner(app.notice.kind, app.notice.text)] : [])];
      if (app.step === 'kiezen') mount(main, await stepKiezen(lead)); // the start page shows these inside its dark top band
      else {
        const view = { bezig: stepBezig, mensen: stepMensen, controleren: stepControleren, opslaan: stepOpslaan }[app.step];
        mount(main, ...lead, await view());
      }
    }
    if (fresh) { window.scrollTo(0, 0); main.classList.remove('enter'); void main.offsetWidth; main.classList.add('enter'); }
    if (my === token) document.title = `${{ sorteren: 'Sorteren', eerder: 'Eerder', mensen: 'Mensen', info: 'Uitleg', contact: 'Contact' }[r]} · Mapjesmaker`;
  }
  onChange(render);
  window.addEventListener('hashchange', () => { render(); });
  emit();
}
