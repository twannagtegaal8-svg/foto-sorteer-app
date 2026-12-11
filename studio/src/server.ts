import { loadConfig } from './config.ts';
import { openDataDb } from './db.ts';
import { adminExists, totpEnabled } from './auth.ts';
import { createApp } from './app.ts';

const cfg = loadConfig();
const db = openDataDb(cfg.dataDir);
if (!adminExists(db)) console.warn('[studio] Er is nog geen beheerdersaccount. Maak er één met: npm run admin:create');
const local = ['127.0.0.1', 'localhost', '::1'].includes(cfg.host);
if (!local && !cfg.cookieSecure) console.warn('[studio] WAARSCHUWING: de server luistert niet alleen lokaal maar de cookie is niet Secure. Zet STUDIO_COOKIE_SECURE=1 en gebruik https.');
if (cfg.publicUrl.startsWith('https://')) {
  if (!cfg.trustProxy) console.warn('[studio] Tip: zet STUDIO_TRUST_PROXY=1 achter de Cloudflare Tunnel, anders ziet de inlogbeperking elk verzoek als hetzelfde adres.');
  if (!totpEnabled(db)) console.warn('[studio] WAARSCHUWING: de studio is via internet bereikbaar maar 2-staps inloggen staat uit. Zet het aan met: npm run totp:setup');
}
const server = createApp(cfg, db);
server.listen(cfg.port, cfg.host, () => console.log(`[studio] luistert op http://${cfg.host}:${cfg.port}/admin  (data: ${cfg.dataDir})`));
const shutdown = (): void => { server.close(); server.closeAllConnections(); db.close(); process.exit(0); };
for (const sig of ['SIGINT', 'SIGTERM', 'SIGBREAK'] as const) process.on(sig, shutdown);
process.on('message', m => { if (m === 'stop') shutdown(); });
