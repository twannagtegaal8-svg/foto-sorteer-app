import { loadConfig } from './config.ts';
import { openDataDb } from './db.ts';
import { adminExists } from './auth.ts';
import { createApp } from './app.ts';

const cfg = loadConfig();
const db = openDataDb(cfg.dataDir);
if (!adminExists(db)) console.warn('[studio] Er is nog geen beheerdersaccount. Maak er één met: npm run admin:create');
const local = ['127.0.0.1', 'localhost', '::1'].includes(cfg.host);
if (!local && !cfg.cookieSecure) console.warn('[studio] WAARSCHUWING: de server luistert niet alleen lokaal maar de cookie is niet Secure. Zet STUDIO_COOKIE_SECURE=1 en gebruik https.');
const server = createApp(cfg, db);
server.listen(cfg.port, cfg.host, () => console.log(`[studio] luistert op http://${cfg.host}:${cfg.port}/admin  (data: ${cfg.dataDir})`));
for (const sig of ['SIGINT', 'SIGTERM'] as const) process.on(sig, () => { server.close(); server.closeAllConnections(); db.close(); process.exit(0); });
