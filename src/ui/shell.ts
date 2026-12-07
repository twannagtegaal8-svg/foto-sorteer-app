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
  const tabsNav = h('nav', { class: 'tabs', 'aria-label': 'Hoofdmenu' });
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
    const tab = (id: Route, label: string, count?: number, what = 'personen') =>
      h('a', { class: 'tab', href: `#${id}`, ...(r === id ? { 'aria-current': 'page' } : {}) }, label,
        count ? h('span', { class: 'count', 'aria-label': `${count} ${what}` }, String(count)) : null);
    tabsNav.replaceChildren(tab('sorteren', 'Sorteren'), tab('eerder', 'Eerder', earlier.length, 'sorteringen'), tab('mensen', 'Mensen', people.length), tab('info', 'Uitleg'));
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
    if (fresh) { main.classList.remove('enter'); void main.offsetWidth; main.classList.add('enter'); }
    if (my === token) document.title = `${{ sorteren: 'Sorteren', eerder: 'Eerder', mensen: 'Mensen', info: 'Uitleg', contact: 'Contact' }[r]} · Mapjesmaker`;
  }
  onChange(render);
  window.addEventListener('hashchange', () => { render(); });
  emit();
}
