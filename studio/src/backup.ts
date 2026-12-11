import { chmodSync, copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { join } from 'node:path';
import type { Db } from './db.ts';

const stamp = (at: number): string => new Date(at).toISOString().replace(/[-:]/g, '').replace(/\..*$/, '').replace('T', '-');
const tighten = (path: string, mode: number): void => { try { chmodSync(path, mode); } catch { /* not supported on this system (Windows) */ } };

export interface BackupResult { dbFile: string; videosCopied: number; secretCopied: boolean; verified: boolean }

/** True when the SQLite file opens and passes SQLite's own integrity check. */
export function databaseIsSound(file: string): boolean {
  let copy: DatabaseSync | undefined;
  try {
    copy = new DatabaseSync(file, { readOnly: true });
    const rows = copy.prepare('PRAGMA integrity_check').all() as { integrity_check: string }[];
    return rows.length === 1 && rows[0].integrity_check === 'ok';
  } catch { return false; } finally { try { copy?.close(); } catch { /* ignore */ } }
}

/**
 * Copies the database (a consistent snapshot, safe while the studio runs), checks the copy, copies secret.key
 * (without it the 2-step login and the TikTok link cannot be read after a restore) and any video that is not in the backup yet.
 * Existing backup files are never overwritten (a changed secret.key keeps the old one beside it). Only the newest `keep` database copies are kept.
 * Everything is readable by the owner only: the database holds the password hash and the sealed tokens.
 */
export function backupData(db: Db, videosDir: string, destDir: string, keep = 7, at = Date.now(), extra: { secretFile?: string } = {}): BackupResult {
  mkdirSync(join(destDir, 'videos'), { recursive: true, mode: 0o700 });
  tighten(destDir, 0o700);
  const dbFile = join(destDir, `studio-${stamp(at)}.db`);
  if (existsSync(dbFile)) rmSync(dbFile);
  db.exec(`VACUUM INTO '${dbFile.replace(/'/g, "''")}'`);
  tighten(dbFile, 0o600);
  if (!databaseIsSound(dbFile)) { rmSync(dbFile, { force: true }); throw new Error('De databasekopie is niet goed (integriteitscontrole mislukt); er is niets bewaard.'); }

  let secretCopied = false;
  if (extra.secretFile && existsSync(extra.secretFile)) {
    const target = join(destDir, 'secret.key');
    if (existsSync(target) && readFileSync(target, 'utf8') !== readFileSync(extra.secretFile, 'utf8')) copyFileSync(target, join(destDir, `secret-${stamp(at)}.key.oud`));
    if (!existsSync(target) || readFileSync(target, 'utf8') !== readFileSync(extra.secretFile, 'utf8')) { copyFileSync(extra.secretFile, target); secretCopied = true; }
    else secretCopied = true;
    tighten(target, 0o600);
  }

  let videosCopied = 0;
  if (existsSync(videosDir)) {
    for (const f of readdirSync(videosDir)) {
      const target = join(destDir, 'videos', f);
      if (existsSync(target)) continue;
      copyFileSync(join(videosDir, f), target);
      tighten(target, 0o600);
      videosCopied++;
    }
  }
  const copies = readdirSync(destDir).filter(f => /^studio-\d{8}-\d{6}\.db$/.test(f)).sort();
  for (const old of copies.slice(0, Math.max(0, copies.length - keep))) rmSync(join(destDir, old));
  return { dbFile, videosCopied, secretCopied, verified: true };
}
