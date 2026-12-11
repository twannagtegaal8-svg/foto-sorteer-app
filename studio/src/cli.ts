import { createInterface } from 'node:readline';
import { loadConfig } from './config.ts';
import { openDataDb } from './db.ts';
import { createAdmin, resetAdminPassword, adminExists, newTotpSecret, base32Encode, totpUri, enableTotp, disableTotp, totpEnabled } from './auth.ts';
import { backupData } from './backup.ts';
import { join } from 'node:path';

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
const db = openDataDb(cfg.dataDir);
try {
  if (cmd === 'admin:create') {
    if (adminExists(db)) throw new Error('Er bestaat al een beheerdersaccount. Gebruik "npm run admin:reset" om het wachtwoord te wijzigen.');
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
    console.log('2-staps inloggen staat aan. Alle sessies zijn beëindigd. Bewaar de sleutel ergens veilig: zonder de app kom je er alleen weer in via "npm run totp:off" op deze pc.');
  } else if (cmd === 'totp:off') {
    disableTotp(db);
    console.log('2-staps inloggen staat uit. Alle sessies zijn beëindigd.');
  } else if (cmd === 'backup') {
    const dest = process.env.STUDIO_BACKUP_DIR ?? join(cfg.dataDir, 'backups');
    const r = backupData(db, join(cfg.dataDir, 'videos'), dest);
    console.log(`Back-up klaar in ${dest}\n  database: ${r.dbFile}\n  nieuwe video's gekopieerd: ${r.videosCopied}`);
    console.log('Let op: bewaar ook data/secret.key apart en veilig (nodig om de TikTok-koppeling te lezen). Zet STUDIO_BACKUP_DIR op een andere schijf voor echte bescherming.');
  } else {
    console.log('Gebruik: npm run admin:create | admin:reset | totp:setup | totp:off | backup');
    process.exitCode = 1;
  }
} catch (e) {
  console.error(e instanceof Error ? e.message : e);
  process.exitCode = 1;
} finally { db.close(); }
