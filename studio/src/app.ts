import { createServer, type Server } from 'node:http';
import { readFileSync, existsSync } from 'node:fs';
import { join, resolve } from 'node:path';
import type { Config } from './config.ts';
import type { Db } from './db.ts';
import { getSession, login, loginAllowed, logout, safeEqual } from './auth.ts';
import {
  COOKIE, HttpError, Router, clientIp, hostAllowed, originAllowed, parseCookies, readJson, send, sendFile, sendJson, sessionCookie,
  type RouteCtx,
} from './http.ts';
import { registerRoutes } from './routes.ts';

const UI_DIR = resolve(import.meta.dirname, '..', 'ui');
const PREFIX = '/admin';

const LOGIN_PAGE = `<!doctype html>
<html lang="nl"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="robots" content="noindex,nofollow"><title>Inloggen</title>
<style>
html,body{height:100%;margin:0}body{display:grid;place-items:center;background:#0d0f12;color:#edf0f4;font:16px/1.5 system-ui,-apple-system,'Segoe UI',sans-serif}
form{width:min(340px,88vw);display:grid;gap:12px}h1{font-size:1.15rem;margin:0 0 4px;font-weight:600}
input{height:44px;border-radius:8px;border:1px solid #2a2f37;background:#171a1e;color:inherit;padding:0 12px;font:inherit}
input:focus{outline:2px solid #5b92ff;outline-offset:1px}
button{height:44px;border:0;border-radius:8px;background:#ffc233;color:#1b1608;font:inherit;font-weight:700;cursor:pointer}
button:disabled{opacity:.6}p{margin:0;min-height:1.4em;color:#ff7d73;font-size:.9rem}
</style></head><body>
<form id="f" autocomplete="on"><h1>Inloggen</h1>
<input name="username" autocomplete="username" placeholder="Gebruikersnaam" required>
<input name="password" type="password" autocomplete="current-password" placeholder="Wachtwoord" required>
<input name="code" inputmode="numeric" autocomplete="one-time-code" maxlength="7" placeholder="Code uit je app (als 2-staps aan staat)">
<button>Inloggen</button><p id="m" role="alert"></p></form>
<script src="/admin/login.js"></script></body></html>`;

const LOGIN_JS = `const f=document.getElementById('f'),m=document.getElementById('m');
f.addEventListener('submit',async e=>{e.preventDefault();m.textContent='';const b=f.querySelector('button');b.disabled=true;
try{const r=await fetch('/admin/api/login',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({username:f.username.value,password:f.password.value,code:f.code.value})});
if(r.ok){location.reload();return}const j=await r.json().catch(()=>({}));m.textContent=j.error||'Inloggen mislukt';}
catch{m.textContent='Geen verbinding'}b.disabled=false});`;

const MIME: Record<string, string> = { '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.html': 'text/html; charset=utf-8', '.svg': 'image/svg+xml', '.woff2': 'font/woff2' };

/** Builds the whole HTTP application. It never serves anything except /admin/... */
export function createApp(cfg: Config, db: Db): Server {
  const router = new Router();

  router.post('/admin/api/login', async rc => {
    if (!originAllowed(rc.req, rc.cfg)) throw new HttpError(403, 'Niet toegestaan');
    const gate = loginAllowed(rc.db, rc.ip);
    if (!gate.allowed) { sendJson(rc.res, 429, { error: 'Te veel pogingen. Probeer het later opnieuw.' }, { 'Retry-After': String(gate.retryAfterSec) }); return; }
    const body = await rc.body();
    const s = login(rc.db, rc.ip, String(rc.req.headers['user-agent'] ?? ''), String(body.username ?? '').slice(0, 100), String(body.password ?? '').slice(0, 200), undefined, { key: rc.cfg.secret, code: String(body.code ?? '').slice(0, 10) });
    if (!s) { sendJson(rc.res, 401, { error: 'Inloggen mislukt' }); return; }
    sendJson(rc.res, 200, { ok: true }, { 'Set-Cookie': sessionCookie(rc.cfg, s.token, Math.floor((s.expiresAt - Date.now()) / 1000)) });
  }, { auth: false });

  router.get('/admin/api/session', rc => {
    const row = rc.db.prepare('SELECT username FROM admin WHERE id = 1').get() as { username: string };
    sendJson(rc.res, 200, { csrf: rc.session!.csrf, username: row.username });
  });

  router.post('/admin/api/logout', rc => {
    logout(rc.db, rc.token);
    sendJson(rc.res, 200, { ok: true }, { 'Set-Cookie': sessionCookie(rc.cfg, '', 0) });
  });

  router.get('/admin/login.js', rc => { send(rc.res, 200, LOGIN_JS, { 'Content-Type': MIME['.js'] }); }, { auth: false });

  // The dashboard shell and its assets are only handed to a logged-in admin.
  router.get('/admin', rc => {
    if (!rc.session) { send(rc.res, 200, LOGIN_PAGE, { 'Content-Type': MIME['.html'] }); return; }
    sendFile(rc.req, rc.res, join(UI_DIR, 'index.html'), MIME['.html']);
  }, { auth: false });

  const asset = (dir: string) => (rc: RouteCtx) => {
    if (!rc.session) { send(rc.res, 404, 'Niet gevonden'); return; }
    const name = rc.params.name;
    if (!/^[a-zA-Z0-9._-]+$/.test(name) || name.startsWith('.')) { send(rc.res, 404, 'Niet gevonden'); return; }
    const file = join(dir, name);
    const ext = name.slice(name.lastIndexOf('.'));
    if (!existsSync(file) || !MIME[ext]) { send(rc.res, 404, 'Niet gevonden'); return; }
    sendFile(rc.req, rc.res, file, MIME[ext], 'no-cache');
  };
  router.get('/admin/ui/:name', asset(UI_DIR), { auth: false });
  router.get('/admin/design/:name', rc => {
    // Reuses the public site's design tokens and font instead of copying them.
    const allowed: Record<string, string> = {
      'tokens.css': join(rc.cfg.designDir, 'tokens.css'),
      'font.woff2': resolve(rc.cfg.designDir, '..', '..', 'node_modules', '@fontsource-variable', 'instrument-sans', 'files', 'instrument-sans-latin-wght-normal.woff2'),
    };
    const file = allowed[rc.params.name];
    if (!rc.session || !file || !existsSync(file)) { send(rc.res, 404, 'Niet gevonden'); return; }
    sendFile(rc.req, rc.res, file, MIME[rc.params.name.slice(rc.params.name.lastIndexOf('.'))], 'no-cache');
  }, { auth: false });

  registerRoutes(router, cfg);

  return createServer((req, res) => {
    void (async () => {
      try {
        // Refuse anything not addressed to this studio (DNS rebinding, a stray proxy) before any routing happens.
        if (!hostAllowed(req, cfg)) { send(res, 404, 'Niet gevonden'); return; }
        const url = new URL(req.url ?? '/', 'http://x');
        if (!url.pathname.startsWith(PREFIX)) { send(res, 404, 'Niet gevonden'); return; }
        const m = router.match(req.method ?? 'GET', url.pathname);
        if (!m) { send(res, 404, 'Niet gevonden'); return; }
        if (m === 'wrong-method') { send(res, 404, 'Niet gevonden'); return; }
        const token = parseCookies(req.headers.cookie)[COOKIE];
        const session = getSession(db, token);
        if (m.route.auth && !session) { sendJson(res, 401, { error: 'Niet ingelogd' }); return; }
        if (m.route.auth && req.method !== 'GET' && req.method !== 'HEAD') {
          const given = String(req.headers['x-csrf-token'] ?? '');
          if (!originAllowed(req, cfg) || !given || !session || !safeEqual(given, session.csrf)) { sendJson(res, 403, { error: 'Ongeldig verzoek' }); return; }
        }
        let cached: Promise<Record<string, unknown>> | undefined;
        await m.route.handler({ req, res, url, params: m.params, cfg, db, ip: clientIp(req, cfg), session, token, body: () => (cached ??= readJson(req)) });
      } catch (e) {
        if (res.headersSent) { res.destroy(); return; }
        if (e instanceof HttpError) sendJson(res, e.status, { error: e.message });
        else { console.error('[studio] fout:', e); sendJson(res, 500, { error: 'Interne fout' }); }
      }
    })();
  });
}
