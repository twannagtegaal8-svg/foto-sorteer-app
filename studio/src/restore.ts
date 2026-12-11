import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, renameSync, rmSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { join } from 'node:path';
import { databaseIsSound } from './backup.ts';
import { SCHEMA_VERSION } from './db.ts';

export interface RestoreResult { restoredDb: string; safetyDir: string; videosCopied: number; missingVideos: string[]; secretRestored: boolean; warnings: string[] }

const stamp = (at: number): string => new Date(at).toISOString().replace(/[-:]/g, '').replace(/\..*$/, '').replace('T', '-');
const WORKER_ALIVE_MS = 20_000;

function metaOf(file: string, key: string): string | undefined {
  const d = new DatabaseSync(file, { readOnly: true });
  try { return (d.prepare('SELECT value FROM meta WHERE key = ?').get(key) as { value: string } | undefined)?.value; } catch { return undefined; } finally { d.close(); }
}

/**
 * Puts a backup back: database, secret.key and any missing videos. The state from just before the restore is kept in
 * data/pre-restore-<time>/ so a restore can itself be undone. Nothing is touched until the backup has been checked.
 * The studio must be stopped first (a running worker is detected from its heartbeat); `force` skips that check.
 */
export function restoreData(opts: { backupDir: string; dataDir: string; dbName?: string; force?: boolean; at?: number }): RestoreResult {
  const at = opts.at ?? Date.now();
  const { backupDir, dataDir } = opts;
  const copies = existsSync(backupDir) ? readdirSync(backupDir).filter(f => /^studio-\d{8}-\d{6}\.db$/.test(f)).sort() : [];
  if (!copies.length) throw new Error(`Er is geen databasekopie (studio-JJJJMMDD-UUMMSS.db) gevonden in ${backupDir}.`);
  const name = opts.dbName ?? copies[copies.length - 1];
  if (!/^studio-\d{8}-\d{6}\.db$/.test(name) || !copies.includes(name)) throw new Error(`Databasekopie ${name} bestaat niet in ${backupDir}. Beschikbaar: ${copies.join(', ')}`);
  const source = join(backupDir, name);

  if (!databaseIsSound(source)) throw new Error(`De databasekopie ${name} is beschadigd (integriteitscontrole mislukt). Kies een oudere kopie met --db.`);
  const version = Number(metaOf(source, 'schema_version') ?? 0);
  if (version > SCHEMA_VERSION) throw new Error(`De databasekopie komt van een nieuwere versie van de studio (schema ${version}, deze code kent ${SCHEMA_VERSION}). Update eerst de studio.`);
  if (!version) throw new Error(`${name} is geen studio-database.`);

  const current = join(dataDir, 'studio.db');
  if (!opts.force && existsSync(current)) {
    let beat = 0;
    try { beat = Number(metaOf(current, 'worker_heartbeat') ?? 0); } catch { /* unreadable current database: nothing running on it */ }
    if (beat && at - beat < WORKER_ALIVE_MS) throw new Error('De studio draait nog (de worker is net actief geweest). Stop eerst de studio (studioctl stop) en probeer opnieuw.');
  }

  const warnings: string[] = [];
  // 1. keep the current state
  const safetyDir = join(dataDir, `pre-restore-${stamp(at)}`);
  mkdirSync(safetyDir, { recursive: true, mode: 0o700 });
  if (existsSync(current)) {
    try {
      const d = new DatabaseSync(current);
      try { d.exec(`VACUUM INTO '${join(safetyDir, 'studio.db').replace(/'/g, "''")}'`); } finally { d.close(); }
    } catch { copyFileSync(current, join(safetyDir, 'studio.db')); }
  }
  if (existsSync(join(dataDir, 'secret.key'))) copyFileSync(join(dataDir, 'secret.key'), join(safetyDir, 'secret.key'));

  // 2. swap the database in (copy beside it first, then rename: never a half-written studio.db)
  const staging = join(dataDir, 'studio.db.restoring');
  copyFileSync(source, staging);
  for (const ext of ['-wal', '-shm']) rmSync(current + ext, { force: true });
  renameSync(staging, current);

  // 3. the secret that belongs to this database
  let secretRestored = false;
  const backupSecret = join(backupDir, 'secret.key');
  if (existsSync(backupSecret)) { copyFileSync(backupSecret, join(dataDir, 'secret.key')); secretRestored = true; }
  else warnings.push('De back-up bevat geen secret.key. Als 2-staps inloggen of TikTok aanstond en secret.key hier anders is, werken die niet; zet dan de oude secret.key terug.');

  // 4. videos that are not on this machine
  const videosDir = join(dataDir, 'videos');
  mkdirSync(videosDir, { recursive: true });
  let videosCopied = 0;
  const bv = join(backupDir, 'videos');
  if (existsSync(bv)) for (const f of readdirSync(bv)) { if (!existsSync(join(videosDir, f))) { copyFileSync(join(bv, f), join(videosDir, f)); videosCopied++; } }
  const restored = new DatabaseSync(current, { readOnly: true });
  let missingVideos: string[] = [];
  try {
    const rows = restored.prepare("SELECT file FROM videos WHERE status NOT IN ('superseded')").all() as { file: string }[];
    missingVideos = rows.map(r => r.file).filter(f => !existsSync(join(videosDir, f)));
  } finally { restored.close(); }
  if (missingVideos.length) warnings.push(`${missingVideos.length} video(s) uit de database staan niet in de back-up en niet op deze machine.`);
  return { restoredDb: source, safetyDir, videosCopied, missingVideos, secretRestored, warnings };
}
