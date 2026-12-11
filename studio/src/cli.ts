import { createInterface } from 'node:readline';
import { loadConfig } from './config.ts';
import { openDataDb } from './db.ts';
import { createAdmin, resetAdminPassword, adminExists } from './auth.ts';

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
  } else {
    console.log('Gebruik: npm run admin:create  of  npm run admin:reset');
    process.exitCode = 1;
  }
} catch (e) {
  console.error(e instanceof Error ? e.message : e);
  process.exitCode = 1;
} finally { db.close(); }
