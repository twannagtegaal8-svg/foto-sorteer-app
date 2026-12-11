import { cpSync, existsSync, mkdirSync, readdirSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import type { Db } from './db.ts';

const stamp = (at: number): string => new Date(at).toISOString().replace(/[-:]/g, '').replace(/\..*$/, '').replace('T', '-');

/**
 * Copies the database (a consistent snapshot, safe while the studio runs) and any video that is not in the backup yet.
 * Existing backup files are never overwritten. Only the newest `keep` database copies are kept.
 */
export function backupData(db: Db, videosDir: string, destDir: string, keep = 7, at = Date.now()): { dbFile: string; videosCopied: number } {
  mkdirSync(join(destDir, 'videos'), { recursive: true });
  const dbFile = join(destDir, `studio-${stamp(at)}.db`);
  if (existsSync(dbFile)) rmSync(dbFile);
  db.exec(`VACUUM INTO '${dbFile.replace(/'/g, "''")}'`);
  let videosCopied = 0;
  if (existsSync(videosDir)) {
    for (const f of readdirSync(videosDir)) {
      const target = join(destDir, 'videos', f);
      if (existsSync(target)) continue;
      cpSync(join(videosDir, f), target);
      videosCopied++;
    }
  }
  const copies = readdirSync(destDir).filter(f => /^studio-\d{8}-\d{6}\.db$/.test(f)).sort();
  for (const old of copies.slice(0, Math.max(0, copies.length - keep))) rmSync(join(destDir, old));
  return { dbFile, videosCopied };
}
