// Mapjesmaker Studio: beheeromgeving. Gewone ES-module zonder framework; alle tekst komt via textContent in de DOM.
// Null en false zijn "niets tonen"; de standaard replaceChildren zou er de tekst "null" van maken.
const nativeReplace = Element.prototype.replaceChildren;
Element.prototype.replaceChildren = function (...kids) { return nativeReplace.apply(this, kids.flat(Infinity).filter(k => k !== null && k !== undefined && k !== false)); };

const STAGES = [
  ['trend_researcher', 'Trends'], ['marketing_strategist', 'Strategie'], ['content_planner', 'Plan'], ['scriptwriter', 'Script'],
  ['creative_director', 'Storyboard'], ['video_producer', 'Beeld'], ['audio_specialist', 'Audio'], ['video_editor', 'Montage'],
  ['caption_writer', 'Bijschrift'], ['quality_controller', 'Controle'], ['publishing_manager', 'Klaarzetten'],
];
const STATUS_NL = { running: 'Bezig', awaiting_approval: 'Wacht op jou', done: 'Goedgekeurd', failed: 'Mislukt', cancelled: 'Geannuleerd', rejected: 'Afgewezen',
  pending_approval: 'Wacht op jou', approved: 'Goedgekeurd', changes_requested: 'Aanpassing gevraagd', superseded: 'Vervangen', published: 'Gepubliceerd',
  scheduled: 'Gepland', missed: 'Gemist', publishing: 'Bezig met posten', in_inbox: 'In TikTok-inbox', queued: 'Wacht', idle: 'Wacht op werk', working: 'Aan het werk', error: 'Fout' };
const FORMAT_NL = { tips: 'Tips', mythe: 'Mythe en waarheid', 'voor-na': 'Voor en na', vraag: 'Vraag en antwoord' };

const state = { csrf: '', user: '', dash: null, agents: [], productions: [], events: [], approvals: [], approvalsTab: 'pending', day: today(), selected: new Set(), route: '', detail: null };
const root = document.getElementById('app');

function today() { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; }
function shiftDay(day, n) { const d = new Date(`${day}T12:00:00`); d.setDate(d.getDate() + n); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; }

/** Maakt een DOM-element. Kinderen die tekst zijn worden als tekst toegevoegd (nooit als HTML). */
function h(tag, props, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props || {})) {
    if (v === null || v === undefined || v === false) continue;
    if (k === 'class') el.className = v;
    else if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (['value', 'checked', 'disabled', 'selected', 'muted', 'controls', 'autoplay', 'loop', 'playsInline'].includes(k)) el[k] = v;
    else el.setAttribute(k, v === true ? '' : String(v));
  }
  const add = k => { if (Array.isArray(k)) k.forEach(add); else if (k !== null && k !== undefined && k !== false) el.append(k instanceof Node ? k : document.createTextNode(String(k))); };
  kids.forEach(add);
  return el;
}

const time = ts => ts ? new Date(ts).toLocaleTimeString('nl-NL', { hour: '2-digit', minute: '2-digit', second: '2-digit' }) : '';
const dateTime = ts => ts ? new Date(ts).toLocaleString('nl-NL', { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : '';
function ago(ts) {
  if (!ts) return 'nog niet';
  const s = Math.max(0, Math.round((Date.now() - ts) / 1000));
  if (s < 10) return 'zojuist';
  if (s < 60) return `${s} sec geleden`;
  if (s < 3600) return `${Math.round(s / 60)} min geleden`;
  if (s < 86400) return `${Math.round(s / 3600)} uur geleden`;
  return `${Math.round(s / 86400)} dagen geleden`;
}
const dur = s => `${Math.round(s)} s`;

async function api(path, opts = {}) {
  const res = await fetch(`/admin/api${path}`, {
    method: opts.method || 'GET', credentials: 'same-origin',
    headers: { ...(opts.body ? { 'Content-Type': 'application/json' } : {}), ...(opts.method && opts.method !== 'GET' ? { 'X-CSRF-Token': state.csrf } : {}) },
    body: opts.body ? JSON.stringify(opts.body) : undefined,
  });
  if (res.status === 401) { location.reload(); throw new Error('Niet ingelogd'); }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `Fout ${res.status}`);
  return data;
}

/* ---------- kleine bouwstenen ---------- */
function toast(message, kind = 'ok') {
  let box = document.getElementById('toasts');
  if (!box) { box = h('div', { id: 'toasts', role: 'status' }); document.body.append(box); }
  const t = h('div', { class: `toast ${kind}` }, message);
  box.append(t);
  setTimeout(() => t.remove(), kind === 'error' ? 7000 : 3500);
}
const pill = (status, label) => h('span', { class: `pill s-${status}` }, label || STATUS_NL[status] || status);
const dot = status => h('span', { class: `dot d-${status}`, 'aria-hidden': 'true' });
function icon(name) {
  const paths = {
    home: 'M3 11l9-8 9 8v9a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z', check: 'M5 12.5l4.5 4.5L19 7.5', film: 'M4 4h16v16H4zM8 4v16M16 4v16M4 9h4M4 15h4M16 9h4M16 15h4',
    bot: 'M12 3v3M7 8h10a3 3 0 0 1 3 3v6a3 3 0 0 1-3 3H7a3 3 0 0 1-3-3v-6a3 3 0 0 1 3-3zM9 13h.01M15 13h.01M9 17h6', cal: 'M5 5h14a1 1 0 0 1 1 1v13a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1zM4 10h16M8 3v4M16 3v4',
    cog: 'M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM19 12a7 7 0 0 0-.1-1.2l2-1.6-2-3.4-2.4 1a7 7 0 0 0-2-1.2L14 3h-4l-.5 2.6a7 7 0 0 0-2 1.2l-2.4-1-2 3.4 2 1.6A7 7 0 0 0 5 12c0 .4 0 .8.1 1.2l-2 1.6 2 3.4 2.4-1a7 7 0 0 0 2 1.2L10 21h4l.5-2.6a7 7 0 0 0 2-1.2l2.4 1 2-3.4-2-1.6c.1-.4.1-.8.1-1.2z',
    play: 'M8 5v14l11-7z', x: 'M6 6l12 12M18 6L6 18', back: 'M15 5l-7 7 7 7', edit: 'M4 20h4L19 9l-4-4L4 16z', plus: 'M12 5v14M5 12h14', out: 'M9 4H5a1 1 0 0 0-1 1v14a1 1 0 0 0 1 1h4M16 8l4 4-4 4M20 12H9',
  };
  const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  s.setAttribute('viewBox', '0 0 24 24'); s.setAttribute('class', 'ico'); s.setAttribute('aria-hidden', 'true');
  const p = document.createElementNS('http://www.w3.org/2000/svg', 'path');
  p.setAttribute('d', paths[name] || ''); p.setAttribute('fill', name === 'play' ? 'currentColor' : 'none'); p.setAttribute('stroke', 'currentColor'); p.setAttribute('stroke-width', '1.8'); p.setAttribute('stroke-linecap', 'round'); p.setAttribute('stroke-linejoin', 'round');
  s.append(p);
  return s;
}
function btn(label, onclick, kind = '', ico = '') {
  const b = h('button', { class: `btn ${kind}`, type: 'button' }, ico ? icon(ico) : null, label);
  b.addEventListener('click', async e => {
    b.disabled = true;
    try { await onclick(e); } catch (err) { toast(err.message, 'error'); } finally { b.disabled = false; }
  });
  return b;
}
function modal(title, content, opts = {}) {
  const close = () => { overlay.remove(); document.removeEventListener('keydown', onKey); opts.onclose?.(); };
  const onKey = e => { if (e.key === 'Escape') close(); };
  const overlay = h('div', { class: 'overlay', role: 'dialog', 'aria-modal': 'true', 'aria-label': title, onclick: e => { if (e.target === overlay) close(); } },
    h('div', { class: `sheet ${opts.wide ? 'wide' : ''}` }, h('button', { class: 'sheet-x', type: 'button', 'aria-label': 'Sluiten', onclick: close }, icon('x')), content));
  document.addEventListener('keydown', onKey);
  document.body.append(overlay);
  overlay.querySelector('button, textarea, input, select')?.focus();
  return { close };
}

/* ---------- gegevens ---------- */
async function refreshData() {
  const [dash, agents, productions] = await Promise.all([api('/dashboard'), api('/agents'), api('/productions')]);
  Object.assign(state, { dash, agents, productions });
  renderNav();
  const r = state.route;
  if (r === '' || r === '/') paintOverview();
  else if (r === '/agents') paintAgents();
  else if (r === '/producties') paintProductions();
  else if (r === '/goedkeuren' && state.approvalsTab === 'pending' && !document.querySelector('.overlay') && dash.videos.pendingApproval !== state.approvals.length) loadApprovals().then(paintApprovals).catch(() => {});
}
let refreshTimer = 0;
const refreshSoon = () => { clearTimeout(refreshTimer); refreshTimer = setTimeout(() => refreshData().catch(() => {}), 350); };

function startStream() {
  const es = new EventSource('/admin/api/stream');
  es.addEventListener('log', e => {
    const ev = JSON.parse(e.data);
    if (state.events.some(x => x.id === ev.id)) return;
    state.events.push(ev);
    if (state.events.length > 300) state.events.shift();
    document.querySelectorAll('.logbox').forEach(box => { const wasBottom = box.scrollTop + box.clientHeight >= box.scrollHeight - 30; box.append(logLine(ev)); while (box.children.length > 120) box.firstChild.remove(); if (wasBottom) box.scrollTop = box.scrollHeight; });
    refreshSoon();
  });
  es.onerror = () => { document.body.classList.add('offline'); };
  es.onopen = () => { document.body.classList.remove('offline'); };
}
setInterval(() => { if (!document.hidden) refreshData().catch(() => {}); }, 6000);

/* ---------- schil ---------- */
const NAV = [['', 'Overzicht', 'home'], ['/goedkeuren', 'Goedkeuren', 'check'], ['/producties', 'Producties', 'film'], ['/agents', 'Agents', 'bot'], ['/planning', 'Planning', 'cal'], ['/instellingen', 'Instellingen', 'cog']];
function renderNav() {
  const nav = document.getElementById('nav');
  if (!nav) return;
  const pending = state.dash?.videos.pendingApproval || 0;
  nav.replaceChildren(...NAV.map(([path, label, ico]) => h('a', { href: `#${path || '/'}`, class: `nav-item ${state.route === path || (path === '' && state.route === '/') ? 'on' : ''}` },
    icon(ico), h('span', null, label), path === '/goedkeuren' && pending ? h('b', { class: 'badge' }, pending) : null)));
  const w = document.getElementById('worker');
  if (w && state.dash) { w.className = `worker ${state.dash.workerAlive ? 'up' : 'down'}`; w.replaceChildren(dot(state.dash.workerAlive ? 'working' : 'error'), state.dash.workerAlive ? 'Worker actief' : 'Worker staat uit'); }
}

function shell() {
  root.replaceChildren(
    h('aside', { class: 'rail' },
      h('div', { class: 'brand' }, h('span', { class: 'brand-mark' }), h('div', null, h('strong', null, 'Mapjesmaker'), h('span', null, 'Studio'))),
      h('nav', { id: 'nav', 'aria-label': 'Hoofdmenu' }),
      h('div', { class: 'rail-foot' }, h('div', { id: 'worker', class: 'worker' }), h('div', { class: 'who' }, h('span', null, state.user), btn('Uitloggen', async () => { await api('/logout', { method: 'POST', body: {} }); location.reload(); }, 'ghost small', 'out')))),
    h('main', { id: 'view', tabindex: '-1' }));
}

/* ---------- routes ---------- */
function route() {
  const hash = location.hash.replace(/^#/, '') || '/';
  state.route = hash === '/' ? '' : hash;
  renderNav();
  const view = document.getElementById('view');
  view.scrollTop = 0; window.scrollTo(0, 0);
  const [, a, b] = hash.split('/');
  if (!a) viewOverview(view);
  else if (a === 'goedkeuren') viewApprovals(view);
  else if (a === 'producties') b ? viewProduction(view, Number(b)) : viewProductions(view);
  else if (a === 'agents') b ? viewAgent(view, b) : viewAgents(view);
  else if (a === 'planning') viewPlanning(view);
  else if (a === 'instellingen') viewSettings(view);
  else viewOverview(view);
  if (a === 'producties' && !b) state.route = '/producties';
  if (a === 'agents' && !b) state.route = '/agents';
}
window.addEventListener('hashchange', route);

const pageHead = (title, sub, ...actions) => h('header', { class: 'page-head' }, h('div', null, h('h1', null, title), sub ? h('p', null, sub) : null), h('div', { class: 'actions' }, ...actions));

/* ---------- overzicht ---------- */
function logLine(ev) {
  const agent = ev.agent ? (state.agents.find(a => a.key === ev.agent)?.name || ev.agent) : 'Studio';
  return h('div', { class: `log l-${ev.level}` }, h('time', null, time(ev.ts)), h('span', { class: 'log-agent' }, agent), h('span', { class: 'log-msg' }, ev.message));
}
function viewOverview(view) {
  view.replaceChildren(
    pageHead('Overzicht', 'Wat de agents nu doen en wat jouw aandacht nodig heeft.', btn('Nieuwe productie', newProductionDialog, 'primary', 'plus')),
    h('div', { id: 'worker-warn' }), h('div', { id: 'kpis', class: 'kpis' }), h('section', { class: 'line-wrap', 'aria-label': 'Productielijn' }, h('div', { id: 'line' })),
    h('div', { class: 'two' },
      h('section', { class: 'panel' }, h('h2', null, 'Agents'), h('div', { id: 'agent-list', class: 'agent-list' })),
      h('section', { class: 'panel' }, h('h2', null, 'Live activiteit'), h('div', { class: 'logbox', id: 'log', role: 'log' }))),
    h('section', { class: 'panel', id: 'waiting' }));
  const log = document.getElementById('log');
  state.events.slice(-80).forEach(e => log.append(logLine(e)));
  log.scrollTop = log.scrollHeight;
  if (!state.dash) refreshData(); else paintOverview();
  if (!state.events.length) api('/events?limit=60').then(ev => { state.events = ev; document.getElementById('log')?.replaceChildren(...ev.map(logLine)); const l = document.getElementById('log'); if (l) l.scrollTop = l.scrollHeight; }).catch(() => {});
  api('/approvals?scope=pending').then(list => { state.approvals = list; paintWaiting(); }).catch(() => {});
}
function paintOverview() {
  const d = state.dash;
  if (!d || !document.getElementById('kpis')) return;
  document.getElementById('worker-warn').replaceChildren(...(d.workerAlive ? [] : [h('div', { class: 'warn' }, h('strong', null, 'De worker draait niet. '), 'Producties wachten tot je de studio start met ', h('code', null, 'npm start'), ' (of ', h('code', null, 'npm run worker'), ').')]));
  const k = (n, label, mod = '') => h('div', { class: `kpi ${mod}` }, h('b', null, n), h('span', null, label));
  document.getElementById('kpis').replaceChildren(
    k(d.agents.active, 'Actieve agents'), k(d.agents.working, 'Nu aan het werk', d.agents.working ? 'live' : ''), k(d.productions.inProgress, 'Producties bezig'),
    k(d.videos.finished, 'Voltooide video’s'), k(d.videos.pendingApproval, 'Wacht op jouw goedkeuring', d.videos.pendingApproval ? 'need' : ''), k(d.publications.scheduled, 'Geplande publicaties'));
  // de productielijn: elk station is een agent, producties staan op hun huidige station
  const running = state.productions.filter(p => p.status === 'running');
  const waiting = state.productions.filter(p => p.status === 'awaiting_approval');
  const stations = STAGES.map(([key, label]) => {
    const agent = state.agents.find(a => a.key === key);
    const here = running.filter(p => p.stage === key);
    return h('li', { class: `st ${agent?.status === 'working' ? 'on' : ''} ${agent?.status === 'error' ? 'err' : ''}` },
      h('span', { class: 'st-dot' }), h('span', { class: 'st-name' }, label), h('span', { class: 'st-chips' }, here.map(p => h('a', { class: 'chip', href: `#/producties/${p.id}`, title: p.topic || 'Productie' }, `#${p.id}`))));
  });
  stations.push(h('li', { class: `st you ${waiting.length ? 'on' : ''}` }, h('span', { class: 'st-dot' }), h('span', { class: 'st-name' }, 'Jij'), h('span', { class: 'st-chips' }, waiting.map(p => h('a', { class: 'chip', href: '#/goedkeuren' }, `#${p.id}`)))));
  document.getElementById('line').replaceChildren(h('ol', { class: 'stations' }, stations));
  document.getElementById('agent-list').replaceChildren(...state.agents.map(a => h('a', { class: `agent-row ${a.status}`, href: `#/agents/${a.key}` },
    dot(a.status), h('div', { class: 'ar-main' }, h('strong', null, a.name), h('span', null, a.status === 'working' ? (a.activity || 'Bezig') : a.status === 'error' ? `Fout: ${a.activity || ''}` : `Laatst actief ${ago(a.lastActive)}`)), h('em', null, `${a.done}×`))));
  paintWaiting();
}
function paintWaiting() {
  const box = document.getElementById('waiting');
  if (!box) return;
  const list = state.approvals.slice(0, 5);
  if (!list.length) { box.replaceChildren(h('h2', null, 'Wacht op jou'), h('p', { class: 'muted' }, 'Niets om te beoordelen. Zodra een video klaar is, staat hij hier.')); return; }
  box.replaceChildren(h('div', { class: 'row-between' }, h('h2', null, `Wacht op jou (${state.dash?.videos.pendingApproval ?? list.length})`), h('a', { class: 'btn primary', href: '#/goedkeuren' }, 'Alles beoordelen')),
    h('div', { class: 'thumbs' }, list.map(v => h('button', { class: 'thumb', type: 'button', onclick: () => openVideo(v.id, list) }, h('img', { src: v.thumbUrl, alt: '', loading: 'lazy' }), h('span', null, v.title)))));
}
function newProductionDialog() {
  const input = h('input', { type: 'text', maxlength: '120', placeholder: 'Bijvoorbeeld: dubbele foto’s (leeg laten = de studio kiest)' });
  const m = modal('Nieuwe productie', h('form', { class: 'form', onsubmit: e => e.preventDefault() },
    h('h2', null, 'Nieuwe productie'), h('p', { class: 'muted' }, 'De agents onderzoeken, schrijven, maken en controleren de video. Daarna staat hij in je goedkeuringsoverzicht. Er wordt niets gepubliceerd.'),
    h('label', null, 'Onderwerp (optioneel)', input),
    h('div', { class: 'form-actions' }, btn('Starten', async () => { const r = await api('/productions', { method: 'POST', body: { topic: input.value } }); toast(`Productie #${r.id} gestart`); m.close(); refreshData(); }, 'primary'))));
}

/* ---------- goedkeuren ---------- */
async function loadApprovals() {
  state.approvals = await api(state.approvalsTab === 'pending' ? '/approvals?scope=pending' : `/approvals?scope=day&day=${state.day}`);
  state.selected = new Set([...state.selected].filter(id => state.approvals.some(v => v.id === id && v.status === 'pending_approval')));
}
function viewApprovals(view) {
  view.replaceChildren(h('div', { id: 'appr' }));
  loadApprovals().then(paintApprovals).catch(e => toast(e.message, 'error'));
}
function paintApprovals() {
  const view = document.getElementById('appr');
  if (!view) return;
  const list = state.approvals;
  const pendingIds = list.filter(v => v.status === 'pending_approval').map(v => v.id);
  const tabs = h('div', { class: 'tabs', role: 'tablist' },
    h('button', { class: state.approvalsTab === 'pending' ? 'on' : '', role: 'tab', onclick: () => { state.approvalsTab = 'pending'; loadApprovals().then(paintApprovals); } }, 'Wacht op beslissing'),
    h('button', { class: state.approvalsTab === 'day' ? 'on' : '', role: 'tab', onclick: () => { state.approvalsTab = 'day'; loadApprovals().then(paintApprovals); } }, 'Per dag'));
  const dayNav = state.approvalsTab === 'day' ? h('div', { class: 'daynav' },
    h('button', { class: 'btn ghost small', onclick: () => { state.day = shiftDay(state.day, -1); loadApprovals().then(paintApprovals); }, 'aria-label': 'Vorige dag' }, icon('back')),
    h('input', { type: 'date', value: state.day, onchange: e => { state.day = e.target.value || today(); loadApprovals().then(paintApprovals); } }),
    h('button', { class: 'btn ghost small flip', onclick: () => { state.day = shiftDay(state.day, 1); loadApprovals().then(paintApprovals); }, 'aria-label': 'Volgende dag' }, icon('back')),
    h('button', { class: 'btn ghost small', onclick: () => { state.day = today(); loadApprovals().then(paintApprovals); } }, 'Vandaag')) : null;
  const tile = v => {
    const pending = v.status === 'pending_approval';
    return h('article', { class: `tile ${state.selected.has(v.id) ? 'sel' : ''} ${v.qcPassed ? '' : 'warned'}` },
      pending ? h('label', { class: 'check', title: 'Selecteren voor bulkactie' }, h('input', { type: 'checkbox', checked: state.selected.has(v.id), onchange: e => { e.target.checked ? state.selected.add(v.id) : state.selected.delete(v.id); paintApprovals(); } }), h('span', { class: 'sr' }, `Selecteer ${v.title}`)) : null,
      h('button', { class: 'poster', type: 'button', onclick: () => openVideo(v.id, list), 'aria-label': `Bekijk ${v.title}` }, h('img', { src: v.thumbUrl, alt: '', loading: 'lazy' }), h('span', { class: 'play' }, icon('play')), h('span', { class: 'len' }, dur(v.duration))),
      h('div', { class: 'tile-body' }, h('strong', null, v.title), h('div', { class: 'meta' }, pill(v.status), v.qcPassed ? null : h('span', { class: 'pill s-warn' }, 'Let op'), v.revision ? h('span', { class: 'muted' }, `versie ${v.revision + 1}`) : null),
        pending ? h('div', { class: 'tile-actions' },
          btn('Goedkeuren', () => decideNow(v.id, 'approve'), 'primary small', 'check'), btn('Afwijzen', () => decideNow(v.id, 'reject'), 'ghost small', 'x')) : null));
  };
  const bar = state.selected.size ? h('div', { class: 'bulkbar' }, h('strong', null, `${state.selected.size} geselecteerd`),
    btn('Goedkeuren', () => bulk('approve'), 'primary', 'check'), btn('Afwijzen', () => bulk('reject'), 'danger', 'x'), btn('Wissen', () => { state.selected.clear(); paintApprovals(); }, 'ghost')) : null;
  view.replaceChildren(
    pageHead('Goedkeuren', 'Niets wordt gepubliceerd zonder jouw goedkeuring.', pendingIds.length ? btn(state.selected.size === pendingIds.length ? 'Selectie wissen' : `Alles selecteren (${pendingIds.length})`, () => { state.selected = state.selected.size === pendingIds.length ? new Set() : new Set(pendingIds); paintApprovals(); }, 'ghost') : null),
    tabs, dayNav,
    list.length ? h('div', { class: 'tiles' }, list.map(tile)) : h('div', { class: 'empty' }, h('strong', null, state.approvalsTab === 'pending' ? 'Alles beoordeeld' : 'Geen video’s op deze dag'), h('p', null, 'Start een productie of zet de autopilot aan bij Instellingen.')),
    bar);
}
async function decideNow(id, decision) {
  if (decision === 'reject') {
    await new Promise(resolve => {
      const note = h('input', { type: 'text', placeholder: 'Reden (optioneel, de studio leert hiervan)' });
      const m = modal('Afwijzen', h('form', { class: 'form', onsubmit: e => e.preventDefault() }, h('h2', null, 'Video afwijzen'), h('label', null, 'Reden', note),
        h('div', { class: 'form-actions' }, btn('Afwijzen', async () => { await api(`/videos/${id}/decision`, { method: 'POST', body: { decision, note: note.value } }); toast('Afgewezen'); m.close(); resolve(); }, 'danger'))), { onclose: resolve });
    });
  } else {
    const r = await api(`/videos/${id}/decision`, { method: 'POST', body: { decision } });
    toast(r.scheduledAt ? `Goedgekeurd. Publicatie gepland voor ${dateTime(r.scheduledAt)}` : 'Goedgekeurd');
  }
  state.selected.delete(id);
  await loadApprovals(); paintApprovals(); refreshData();
}
async function bulk(decision) {
  const ids = [...state.selected];
  if (decision === 'reject' && !confirm(`${ids.length} video’s afwijzen?`)) return;
  const r = await api('/approvals/bulk', { method: 'POST', body: { ids, decision } });
  const ok = r.results.filter(x => x.ok).length;
  toast(`${ok} van ${ids.length} ${decision === 'approve' ? 'goedgekeurd' : 'afgewezen'}`, ok === ids.length ? 'ok' : 'error');
  state.selected.clear(); await loadApprovals(); paintApprovals(); refreshData();
}
function openVideo(id, list) {
  const v = list.find(x => x.id === id);
  if (!v) return;
  const pending = v.status === 'pending_approval';
  const note = h('textarea', { rows: '3', placeholder: 'Wat moet er anders? Bijvoorbeeld: maak het korter, rustiger, of kies een ander onderwerp.' });
  const stage = h('select', null, ...[['', 'Automatisch (de studio kiest)'], ['scriptwriter', 'Script opnieuw schrijven'], ['creative_director', 'Beeld en storyboard aanpassen'], ['audio_specialist', 'Andere muziek'], ['caption_writer', 'Bijschrift aanpassen']].map(([k, l]) => h('option', { value: k }, l)));
  const idx = list.findIndex(x => x.id === id);
  const next = () => { const n = list[idx + 1]; if (n) { m.close(); openVideo(n.id, list); } };
  const done = async () => { await loadApprovals().catch(() => {}); if (document.getElementById('appr')) paintApprovals(); refreshData(); };
  const qc = v.qc;
  const decide = pending ? h('div', { class: 'decide' },
        h('div', { class: 'decide-main' }, btn('Goedkeuren', async () => { const r = await api(`/videos/${id}/decision`, { method: 'POST', body: { decision: 'approve' } }); toast(r.scheduledAt ? `Goedgekeurd. Gepland voor ${dateTime(r.scheduledAt)}` : 'Goedgekeurd'); await done(); next(); if (!list[idx + 1]) m.close(); }, 'primary big', 'check'),
          btn('Afwijzen', async () => { await api(`/videos/${id}/decision`, { method: 'POST', body: { decision: 'reject', note: note.value } }); toast('Afgewezen'); await done(); next(); if (!list[idx + 1]) m.close(); }, 'danger', 'x')),
        h('details', null, h('summary', null, 'Aanpassingen aanvragen'), note, h('label', { class: 'inline' }, 'Opnieuw beginnen bij', stage),
          btn('Aanpassing aanvragen', async () => { await api(`/videos/${id}/decision`, { method: 'POST', body: { decision: 'changes', note: note.value, ...(stage.value ? { fromStage: stage.value } : {}) } }); toast('De agents maken een nieuwe versie'); await done(); m.close(); }, 'ghost', 'edit'))) : null;
  const content = h('div', { class: 'viewer' },
    h('div', { class: 'player' }, h('video', { src: v.videoUrl, poster: v.thumbUrl, controls: true, playsInline: true, preload: 'metadata' })),
    h('div', { class: 'info' },
      h('h2', null, v.title), h('div', { class: 'meta' }, pill(v.status), h('span', { class: 'muted' }, `${dur(v.duration)} · ${v.width}×${v.height}${v.revision ? ` · versie ${v.revision + 1}` : ''}`)),
      decide,
      h('h3', null, 'Bijschrift'), h('p', { class: 'caption' }, v.caption), h('p', { class: 'tags' }, v.hashtags.join(' ')),
      h('h3', null, 'Script'), h('ol', { class: 'script' }, (v.script.lines || []).map(l => h('li', null, h('span', null, l.text), h('em', null, `${l.seconds} s`)))),
      h('h3', null, 'Muziek'), h('p', { class: 'muted' }, v.audio ? `${v.audio.license} (${v.audio.bpm ? `${v.audio.bpm} bpm, ` : ''}${v.audio.key || v.audio.source})` : 'Onbekend'),
      h('h3', null, `Kwaliteitscontrole${qc ? ` (${qc.score}%)` : ''}`),
      h('ul', { class: 'qc' }, (qc?.checks || []).map(c => h('li', { class: c.ok ? 'ok' : 'bad' }, h('span', null, c.ok ? '✓' : '✗'), h('span', null, c.label), h('em', null, c.detail)))),
      v.note ? h('p', { class: 'muted' }, `Jouw notitie: ${v.note}`) : null));
  const m = modal(v.title, content, { wide: true, onclose: () => { content.querySelector('video')?.pause(); } });
}

/* ---------- producties ---------- */
function viewProductions(view) {
  view.replaceChildren(pageHead('Producties', 'Elke video die de studio maakt, van idee tot goedkeuring.', btn('Nieuwe productie', newProductionDialog, 'primary', 'plus')), h('div', { id: 'prod-list' }));
  paintProductions(); refreshData();
}
function paintProductions() {
  const box = document.getElementById('prod-list');
  if (!box) return;
  if (!state.productions.length) { box.replaceChildren(h('div', { class: 'empty' }, h('strong', null, 'Nog geen producties'), h('p', null, 'Start er een met “Nieuwe productie”.'))); return; }
  box.replaceChildren(h('div', { class: 'table', role: 'table' },
    h('div', { class: 'tr th', role: 'row' }, ...['#', 'Onderwerp', 'Formaat', 'Status', 'Fase', 'Gestart'].map(t => h('span', { role: 'columnheader' }, t))),
    ...state.productions.map(p => h('a', { class: 'tr', role: 'row', href: `#/producties/${p.id}` },
      h('span', null, p.id), h('span', null, p.topic || 'Wordt gekozen…', p.revision ? h('em', { class: 'muted' }, ` · versie ${p.revision + 1}`) : null), h('span', null, FORMAT_NL[p.format] || '–'), h('span', null, pill(p.status)),
      h('span', null, (STAGES.find(s => s[0] === p.stage) || [0, p.stage.replace(/_/g, ' ')])[1]), h('span', { class: 'muted' }, `${ago(p.createdAt)}${p.source === 'autopilot' ? ' · autopilot' : ''}`)))));
}
async function viewProduction(view, id) {
  view.replaceChildren(h('p', { class: 'muted' }, 'Laden…'));
  const p = await api(`/productions/${id}`).catch(e => { toast(e.message, 'error'); return null; });
  if (!p) return;
  const section = (title, ...kids) => h('section', { class: 'panel' }, h('h2', null, title), ...kids);
  view.replaceChildren(
    h('a', { class: 'back', href: '#/producties' }, icon('back'), 'Alle producties'),
    pageHead(`#${p.id} ${p.topic || 'Productie'}`, `${STATUS_NL[p.status] || p.status}${p.error ? ` · ${p.error}` : ''}`, p.status === 'running' ? btn('Annuleren', async () => { await api(`/productions/${id}/cancel`, { method: 'POST', body: {} }); toast('Geannuleerd'); viewProduction(view, id); }, 'ghost') : null),
    p.feedback ? h('div', { class: 'warn' }, h('strong', null, 'Laatste opmerking: '), p.feedback) : null,
    section('Verloop', h('ol', { class: 'timeline' }, p.tasks.map(t => h('li', { class: `tl ${t.status}` }, dot(t.status === 'done' ? 'idle' : t.status === 'running' ? 'working' : t.status === 'failed' ? 'error' : 'queued'),
      h('div', null, h('strong', null, t.name || t.agent, t.revision ? h('em', { class: 'muted' }, ` · poging ${t.revision + 1}`) : null), h('span', null, t.error || t.summary || STATUS_NL[t.status]), h('time', null, time(t.finishedAt || t.startedAt))))))),
    p.videos.length ? section('Video’s', h('div', { class: 'tiles small' }, p.videos.map(v => h('article', { class: 'tile' }, h('button', { class: 'poster', type: 'button', onclick: () => openVideo(v.id, p.videos) }, h('img', { src: v.thumbUrl, alt: '' }), h('span', { class: 'play' }, icon('play')), h('span', { class: 'len' }, dur(v.duration))), h('div', { class: 'tile-body' }, h('strong', null, v.title), pill(v.status)))))) : null,
    h('div', { class: 'two' },
      section('Onderwerp en strategie', p.trend ? h('dl', null, h('dt', null, 'Gekozen'), h('dd', null, `${p.trend.topic} (score ${p.trend.score})`), h('dt', null, 'Waarom'), h('dd', null, p.trend.reasons.join(', ') || '–'), h('dt', null, 'Andere kandidaten'), h('dd', null, p.trend.candidates.slice(1).map(c => `${c.topic} (${c.score})`).join(', ')),
        p.strategy ? [h('dt', null, 'Toon'), h('dd', null, p.strategy.tone), h('dt', null, 'Kernboodschap'), h('dd', null, p.strategy.keyMessage), h('dt', null, 'Doel'), h('dd', null, p.strategy.goal)] : null) : h('p', { class: 'muted' }, 'Nog niet bepaald')),
      section('Script', p.script ? h('ol', { class: 'script' }, p.script.lines.map(l => h('li', null, h('span', null, l.text), h('em', null, `${l.seconds} s`)))) : h('p', { class: 'muted' }, 'Nog niet geschreven'))));
}

/* ---------- agents ---------- */
function viewAgents(view) {
  view.replaceChildren(pageHead('Agents', 'Twaalf specialisten, aangestuurd door één orchestrator.'), h('div', { id: 'agent-grid', class: 'agent-grid' }));
  paintAgents(); refreshData();
}
function paintAgents() {
  const box = document.getElementById('agent-grid');
  if (!box) return;
  box.replaceChildren(...state.agents.map(a => h('a', { class: `agent-card ${a.status}`, href: `#/agents/${a.key}` },
    h('div', { class: 'ac-top' }, h('span', { class: 'ac-num' }, a.position), dot(a.status), h('span', { class: 'ac-status' }, STATUS_NL[a.status])),
    h('strong', null, a.name), h('p', null, a.role),
    h('div', { class: 'ac-foot' }, h('span', null, `${a.done} klaar`), a.failed ? h('span', { class: 'bad' }, `${a.failed} mislukt`) : null, h('span', null, a.status === 'working' ? (a.activity || 'Bezig') : ago(a.lastActive))))));
}
async function viewAgent(view, key) {
  const a = await api(`/agents/${key}`).catch(e => { toast(e.message, 'error'); return null; });
  if (!a) return;
  view.replaceChildren(h('a', { class: 'back', href: '#/agents' }, icon('back'), 'Alle agents'),
    pageHead(a.name, a.role), h('div', { class: 'meta big' }, dot(a.status), h('strong', null, STATUS_NL[a.status]), h('span', { class: 'muted' }, a.status === 'working' ? (a.activity || '') : `Laatst actief ${ago(a.lastActive)}`), h('span', { class: 'muted' }, `${a.done} klaar, ${a.failed} mislukt`)),
    h('section', { class: 'panel' }, h('h2', null, 'Taakgeschiedenis en resultaten'),
      a.tasks.length ? h('div', { class: 'tasks' }, a.tasks.map(t => h('details', { class: `task ${t.status}` },
        h('summary', null, dot(t.status === 'done' ? 'idle' : t.status === 'running' ? 'working' : t.status === 'failed' ? 'error' : 'queued'), h('span', { class: 'ts' }, t.productionId ? `Productie #${t.productionId}` : 'Algemeen'), h('span', { class: 'tsum' }, t.error || t.summary || STATUS_NL[t.status]), h('time', null, ago(t.finishedAt || t.startedAt || t.createdAt))),
        h('pre', null, t.result ? JSON.stringify(t.result, null, 2).slice(0, 4000) : 'Geen resultaat opgeslagen')))) : h('p', { class: 'muted' }, 'Deze agent heeft nog geen taken uitgevoerd.')));
}

/* ---------- planning ---------- */
async function viewPlanning(view) {
  view.replaceChildren(h('p', { class: 'muted' }, 'Laden…'));
  const [pubs, tt, approved] = await Promise.all([api('/publications'), api('/tiktok/status'), api('/approvals?scope=decided')]);
  const unscheduled = approved.filter(v => v.status === 'approved' && !pubs.some(p => p.videoId === v.id && ['scheduled', 'publishing', 'published', 'in_inbox'].includes(p.status)));
  const when = h('input', { type: 'datetime-local' });
  view.replaceChildren(
    pageHead('Planning', 'Gepubliceerd wordt alleen wat jij hebt goedgekeurd.'),
    h('section', { class: 'panel' }, h('h2', null, 'TikTok'),
      h('div', { class: 'meta big' }, dot(tt.connected ? 'working' : 'queued'), h('strong', null, tt.connected ? 'Account gekoppeld' : tt.appConfigured ? 'App ingesteld, account nog niet gekoppeld' : 'Nog niet ingesteld')),
      h('p', { class: 'muted' }, 'Posten gaat via de officiële TikTok-API. Zolang TikTok de app niet heeft goedgekeurd, kan alleen privé worden geplaatst. Standaard komt de video als concept in je TikTok-inbox en rond jij het daar af.'),
      tt.connected ? null : btn('Account koppelen', async () => { const r = await api('/tiktok/connect', { method: 'POST', body: {} }); location.href = r.url; }, 'primary')),
    h('section', { class: 'panel' }, h('h2', null, 'Publicaties'),
      pubs.length ? h('div', { class: 'table' }, h('div', { class: 'tr th pubs' }, ...['Video', 'Wanneer', 'Platform', 'Status', ''].map(t => h('span', null, t))),
        ...pubs.map(p => h('div', { class: 'tr pubs' }, h('span', null, p.title), h('span', null, dateTime(p.scheduledAt)), h('span', null, 'TikTok'), h('span', null, pill(p.status), p.error ? h('em', { class: 'muted' }, ` ${p.error}`) : null),
          h('span', null, p.status === 'scheduled' ? btn('Annuleren', async () => { await api(`/publications/${p.id}/cancel`, { method: 'POST', body: {} }); viewPlanning(view); }, 'ghost small') : null)))) : h('p', { class: 'muted' }, 'Nog geen geplande publicaties. Zodra je een video goedkeurt, wordt er een moment gepland.')),
    unscheduled.length ? h('section', { class: 'panel' }, h('h2', null, 'Goedgekeurd, nog niet gepland'), h('div', { class: 'table' }, ...unscheduled.map(v => h('div', { class: 'tr pubs' }, h('span', null, v.title), h('span', null, when.cloneNode()), h('span', null), h('span', null), h('span', null, btn('Inplannen', async e => { const input = e.target.closest('.tr').querySelector('input'); await api(`/videos/${v.id}/schedule`, { method: 'POST', body: input.value ? { at: new Date(input.value).getTime() } : {} }); toast('Gepland'); viewPlanning(view); }, 'primary small')))))) : null);
}

/* ---------- instellingen ---------- */
async function viewSettings(view) {
  const s = await api('/settings');
  const num = (v, min, max) => h('input', { type: 'number', value: String(v), min, max });
  const ap = { enabled: h('input', { type: 'checkbox', checked: s.autopilot.enabled }), perDay: num(s.autopilot.perDay, 0, 10), maxPending: num(s.autopilot.maxPending, 1, 30), intervalMin: num(s.autopilot.intervalMin, 5, 720) };
  const po = { hour: num(s.posting.hour, 0, 23), minute: num(s.posting.minute, 0, 59), maxPerDay: num(s.posting.maxPerDay, 1, 3), autoSchedule: h('input', { type: 'checkbox', checked: s.posting.autoSchedule }),
    mode: h('select', null, h('option', { value: 'inbox', selected: s.posting.mode === 'inbox' }, 'Concept in mijn TikTok-inbox'), h('option', { value: 'direct', selected: s.posting.mode === 'direct' }, 'Direct posten')),
    privacy: h('select', null, ...[['SELF_ONLY', 'Alleen ik'], ['MUTUAL_FOLLOW_FRIENDS', 'Vrienden'], ['FOLLOWER_OF_CREATOR', 'Volgers'], ['PUBLIC_TO_EVERYONE', 'Iedereen']].map(([v, l]) => h('option', { value: v, selected: s.posting.privacy === v }, l))) };
  const feeds = h('textarea', { rows: '3', placeholder: 'Eén https-adres per regel (RSS of Atom)' }); feeds.value = s.trendFeeds.join('\n');
  const kw = h('input', { type: 'text', placeholder: 'bijvoorbeeld: vakantie, opslag, kerst' }); kw.value = s.trendKeywords.join(', ');
  const prov = h('select', null, h('option', { value: 'lokaal', selected: s.provider === 'lokaal' }, 'Lokaal en gratis (regelgebaseerd)'), h('option', { value: 'claude', selected: s.provider === 'claude', disabled: !s.paidProvidersAllowed }, s.paidProvidersAllowed ? 'Claude (betaald)' : 'Claude (betaald, uitgeschakeld op de server)'));
  const save = body => async () => { await api('/settings', { method: 'PUT', body }); toast('Opgeslagen'); refreshData(); };
  const field = (label, input, hint) => h('label', { class: 'field' }, h('span', null, label), input, hint ? h('small', null, hint) : null);
  view.replaceChildren(pageHead('Instellingen', 'Alles wat de studio zelfstandig mag doen, stel je hier in.'),
    h('section', { class: 'panel form' }, h('h2', null, 'Autopilot'), h('p', { class: 'muted' }, 'De studio maakt zelf video’s en zet ze in je goedkeuringsoverzicht. Er wordt nooit iets gepubliceerd zonder jouw goedkeuring.'),
      field('Autopilot aan', ap.enabled), field('Video’s per dag', ap.perDay), field('Maximaal wachtend op jou', ap.maxPending, 'De studio pauzeert als er zoveel video’s op beoordeling wachten.'), field('Minuten tussen producties', ap.intervalMin),
      btn('Opslaan', async () => save({ autopilot: { enabled: ap.enabled.checked, perDay: Number(ap.perDay.value), maxPending: Number(ap.maxPending.value), intervalMin: Number(ap.intervalMin.value) } })(), 'primary')),
    h('section', { class: 'panel form' }, h('h2', null, 'Publicatie'), field('Na goedkeuring automatisch inplannen', po.autoSchedule, 'Dit plant alleen in; het posten gebeurt pas als TikTok is gekoppeld.'), field('Uur', po.hour), field('Minuut', po.minute), field('Maximaal per dag', po.maxPerDay), field('Manier', po.mode), field('Zichtbaarheid', po.privacy, 'Een niet-goedgekeurde TikTok-app mag alleen privé plaatsen.'),
      btn('Opslaan', async () => save({ posting: { hour: Number(po.hour.value), minute: Number(po.minute.value), maxPerDay: Number(po.maxPerDay.value), autoSchedule: po.autoSchedule.checked, mode: po.mode.value, privacy: po.privacy.value } })(), 'primary')),
    h('section', { class: 'panel form' }, h('h2', null, 'Onderwerpen en bronnen'), field('Eigen trefwoorden', kw, 'Onderwerpen met deze woorden krijgen voorrang.'), field('Nieuwsbronnen (RSS)', feeds, 'Leeg = geen verbinding naar buiten voor trends.'),
      btn('Opslaan', async () => save({ trendKeywords: kw.value.split(',').map(x => x.trim()).filter(Boolean), trendFeeds: feeds.value.split('\n').map(x => x.trim()).filter(Boolean) })(), 'primary')),
    h('section', { class: 'panel form' }, h('h2', null, 'AI-provider'), field('Provider', prov, 'Betaalde diensten staan standaard uit en worden alleen gebruikt als jij ze op de server aanzet.'), btn('Opslaan', async () => save({ provider: prov.value })(), 'primary')));
}

/* ---------- start ---------- */
(async function start() {
  try {
    const s = await api('/session');
    state.csrf = s.csrf; state.user = s.username;
  } catch { return; }
  shell(); route(); refreshData().catch(() => {}); startStream();
})();
