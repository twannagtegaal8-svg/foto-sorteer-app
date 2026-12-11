import { createInterface } from 'node:readline';
import { loadConfig } from './config.ts';
import { openDataDb } from './db.ts';
import { createAdmin, resetAdminPassword, adminExists, newTotpSecret, base32Encode, totpUri, enableTotp, disableTotp, totpEnabled } from './auth.ts';
import { backupData } from './backup.ts';
import { restoreData } from './restore.ts';
import { cleanupWorkDirs } from './cleanup.ts';
import { statusReport } from './status.ts';
import { SCHEMA_VERSION } from './db.ts';
import { join } from 'node:path';

const args = process.argv.slice(3);
const flag = (name: string): boolean => args.includes(`--${name}`);
const option = (name: string): string | undefined => { const i = args.indexOf(`--${name}`); return i >= 0 ? args[i + 1] : undefined; };

function ask(question: string, hidden = false): Promise<string> {
  return new Promise(resolve => {
    const rl = createInterface({ input: process.stdin, output: process.stdout, terminal: !!process.stdin.isTTY });
    if (hidden && process.stdin.isTTY) {
      const out = rl as unknown as { _writeToOutput: (s: string) => void };
      out._writeToOutput = (s: string) => { if (s.includes(question)) process.stdout.write(s); };
    }
    rl.question(question, a => { rl.close(); if (hidden) process.stdout.write('\n'); resolve(a); });
  });
}

const cmd = process.argv[2];
const cfg = loadConfig();
const backupDir = process.env.STUDIO_BACKUP_DIR ?? join(cfg.dataDir, 'backups');
const bytes = (n: number): string => n > 1024 * 1024 ? `${(n / 1048576).toFixed(1)} MB` : `${Math.round(n / 1024)} kB`;
// A restore swaps the database file, so it must not hold the old one open.
if (cmd === 'restore') {
  try {
    const from = option('from') ?? backupDir;
    if (!flag('yes')) {
      console.log(`Herstellen vanuit ${from} naar ${cfg.dataDir}.\nDe huidige database en secret.key worden eerst bewaard in ${cfg.dataDir}/pre-restore-<tijd>/.`);
      if ((await ask('Typ "ja" om door te gaan: ')).trim().toLowerCase() !== 'ja') { console.log('Afgebroken. Er is niets veranderd.'); process.exit(1); }
    }
    const r = restoreData({ backupDir: from, dataDir: cfg.dataDir, dbName: option('db'), force: flag('force') });
    console.log(`Hersteld uit ${r.restoredDb}\n  video's teruggezet: ${r.videosCopied}\n  secret.key teruggezet: ${r.secretRestored ? 'ja' : 'nee'}\n  vorige toestand bewaard in: ${r.safetyDir}`);
    for (const w of r.warnings) console.log(`  LET OP: ${w}`);
    console.log('Start de studio daarna opnieuw (studioctl start) en controleer met: studioctl status');
  } catch (e) { console.error(e instanceof Error ? e.message : e); process.exitCode = 1; }
  process.exit(process.exitCode ?? 0);
}
const db = openDataDb(cfg.dataDir);
try {
  if (cmd === 'admin:create') {
    if (adminExists(db)) throw new Error('Er bestaat al een beheerdersaccount. Gebruik admin:reset (op de VPS: studioctl admin-reset) om het wachtwoord te wijzigen.');
    const user = process.env.STUDIO_ADMIN_USER ?? await ask('Gebruikersnaam: ');
    const pw = process.env.STUDIO_ADMIN_PASSWORD ?? await ask('Wachtwoord (minimaal 12 tekens): ', true);
    if (!process.env.STUDIO_ADMIN_PASSWORD && pw !== await ask('Herhaal wachtwoord: ', true)) throw new Error('De wachtwoorden komen niet overeen');
    createAdmin(db, user.trim(), pw);
    console.log(`Beheerder "${user.trim()}" aangemaakt. Start de studio met: npm start`);
  } else if (cmd === 'admin:reset') {
    const pw = process.env.STUDIO_ADMIN_PASSWORD ?? await ask('Nieuw wachtwoord (minimaal 12 tekens): ', true);
    resetAdminPassword(db, pw);
    console.log('Wachtwoord gewijzigd. Alle sessies zijn beëindigd.');
  } else if (cmd === 'totp:setup') {
    if (!adminExists(db)) throw new Error('Maak eerst een beheerdersaccount met: npm run admin:create');
    if (totpEnabled(db)) throw new Error('2-staps inloggen staat al aan. Zet het eerst uit met: npm run totp:off');
    const user = (db.prepare('SELECT username FROM admin WHERE id = 1').get() as { username: string }).username;
    const secret = newTotpSecret();
    console.log('Voeg deze sleutel toe aan een authenticator-app (Google Authenticator, Microsoft Authenticator, Aegis, 2FAS...):');
    console.log(`\n  Sleutel:  ${base32Encode(secret).match(/.{1,4}/g)!.join(' ')}\n  Of link:  ${totpUri(user, secret)}\n`);
    enableTotp(db, cfg.secret, secret, (await ask('Typ de 6-cijferige code die de app nu toont: ')).trim());
    console.log('2-staps inloggen staat aan. Alle sessies zijn beëindigd. Bewaar de sleutel ergens veilig: zonder de app kom je er alleen weer in via totp:off (op de VPS: studioctl totp-off).');
  } else if (cmd === 'totp:off') {
    disableTotp(db);
    console.log('2-staps inloggen staat uit. Alle sessies zijn beëindigd.');
  } else if (cmd === 'backup') {
    const r = backupData(db, join(cfg.dataDir, 'videos'), backupDir, Number(process.env.STUDIO_BACKUP_KEEP ?? 14), Date.now(), { secretFile: join(cfg.dataDir, 'secret.key') });
    console.log(`Back-up klaar in ${backupDir}\n  database: ${r.dbFile} (gecontroleerd)\n  secret.key meegenomen: ${r.secretCopied ? 'ja' : 'nee (STUDIO_SECRET staat in de omgeving; bewaar die zelf)'}\n  nieuwe videobestanden gekopieerd: ${r.videosCopied}`);
    console.log('Let op: deze map staat op dezelfde machine. Kopieer hem ook naar een andere plek (zie de installatiehandleiding, "Back-ups buiten de VPS").');
  } else if (cmd === 'cleanup') {
    const r = cleanupWorkDirs(db, cfg.dataDir, Number(option('days') ?? 14));
    console.log(`Opgeruimd: ${r.removed} werkmap(pen), ${bytes(r.freedBytes)} vrijgemaakt. Eindvideo's zijn niet aangeraakt.`);
  } else if (cmd === 'db:init') {
    const ok = (db.prepare('PRAGMA integrity_check').all() as { integrity_check: string }[])[0]?.integrity_check === 'ok';
    if (!ok) throw new Error('De database is beschadigd (integriteitscontrole mislukt). Herstel een back-up met: studioctl restore');
    console.log(`Database klaar in ${cfg.dataDir} (schema ${SCHEMA_VERSION}, 12 agents, integriteit in orde).`);
  } else if (cmd === 'status') {
    const r = statusReport(db, cfg.dataDir, backupDir);
    if (flag('json')) console.log(JSON.stringify(r, null, 2));
    else {
      const yn = (b: boolean): string => b ? 'ja' : 'nee';
      console.log([
        `Beheerder aangemaakt:  ${yn(r.admin)}`, `2-staps inloggen:      ${yn(r.totp)}`,
        `Worker actief:         ${r.worker.alive ? 'ja' : `nee${r.worker.lastSeenSecondsAgo !== null ? ` (laatst ${r.worker.lastSeenSecondsAgo} s geleden)` : ''}`}`,
        `Wachtrij:              ${r.jobs.queued} wachtend, ${r.jobs.running} bezig, ${r.jobs.failed} mislukt`,
        `Producties:            ${r.productions.running} bezig, ${r.productions.awaitingApproval} wachten op jouw goedkeuring`,
        `Publicaties:           ${r.publications.scheduled} gepland, ${r.publications.missed} gemist`,
        `Schijf (data):         ${r.disk.freeMb} MB vrij van ${r.disk.totalMb} MB`,
        `Geheugen:              ${r.memory.availableMb} MB beschikbaar van ${r.memory.totalMb} MB`,
        `Video's:               ${r.videos.count} (${r.videos.sizeMb} MB), werkmappen ${r.workDirMb} MB`,
        `Laatste back-up:       ${r.backup.lastAgeHours === null ? 'GEEN BACK-UP GEVONDEN' : `${r.backup.lastAgeHours} uur geleden (${r.backup.copies} kopieën in ${r.backup.dir})`}`,
        `Database-schema:       ${r.schemaVersion} (code verwacht ${r.codeSchemaVersion})`,
      ].join('\n'));
    }
  } else {
    console.log('Gebruik: npm run admin:create | admin:reset | totp:setup | totp:off | db:init | status | backup | restore | cleanup');
    process.exitCode = 1;
  }
} catch (e) {
  console.error(e instanceof Error ? e.message : e);
  process.exitCode = 1;
} finally { db.close(); }
