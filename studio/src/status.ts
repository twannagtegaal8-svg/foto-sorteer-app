import { existsSync, readdirSync, statSync, statfsSync } from 'node:fs';
import { freemem, totalmem } from 'node:os';
import { join } from 'node:path';
import type { Db } from './db.ts';
import { SCHEMA_VERSION } from './db.ts';
import { adminExists, totpEnabled } from './auth.ts';

function dirSize(dir: string): number {
  if (!existsSync(dir)) return 0;
  let total = 0;
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    const p = join(dir, e.name);
    total += e.isDirectory() ? dirSize(p) : statSync(p).size;
  }
  return total;
}

const count = (db: Db, sql: string): number => (db.prepare(sql).get() as { n: number }).n;
const meta = (db: Db, key: string): string | undefined => (db.prepare('SELECT value FROM meta WHERE key = ?').get(key) as { value: string } | undefined)?.value;

/** One snapshot of how the studio is doing. `studioctl status` and `studioctl doctor` print it. */
export function statusReport(db: Db, dataDir: string, backupDir: string, at = Date.now()) {
  const beat = Number(meta(db, 'worker_heartbeat') ?? 0);
  const st = statfsSync(dataDir);
  const copies = existsSync(backupDir) ? readdirSync(backupDir).filter(f => /^studio-\d{8}-\d{6}\.db$/.test(f)).sort() : [];
  const last = copies.length ? statSync(join(backupDir, copies[copies.length - 1])).mtimeMs : null;
  const videosDir = join(dataDir, 'videos');
  return {
    schemaVersion: Number(meta(db, 'schema_version') ?? 0), codeSchemaVersion: SCHEMA_VERSION,
    admin: adminExists(db), totp: totpEnabled(db),
    worker: { alive: !!beat && at - beat < 20_000, lastSeenSecondsAgo: beat ? Math.round((at - beat) / 1000) : null },
    jobs: { queued: count(db, "SELECT COUNT(*) AS n FROM jobs WHERE status = 'queued'"), running: count(db, "SELECT COUNT(*) AS n FROM jobs WHERE status = 'running'"), failed: count(db, "SELECT COUNT(*) AS n FROM jobs WHERE status = 'failed'") },
    productions: { running: count(db, "SELECT COUNT(*) AS n FROM productions WHERE status = 'running'"), awaitingApproval: count(db, "SELECT COUNT(*) AS n FROM productions WHERE status = 'awaiting_approval'") },
    publications: { scheduled: count(db, "SELECT COUNT(*) AS n FROM publications WHERE status = 'scheduled'"), missed: count(db, "SELECT COUNT(*) AS n FROM publications WHERE status = 'missed'") },
    disk: { freeMb: Math.floor((st.bavail * st.bsize) / 1048576), totalMb: Math.floor((st.blocks * st.bsize) / 1048576) },
    memory: { availableMb: Math.round(freemem() / 1048576), totalMb: Math.round(totalmem() / 1048576) },
    videos: { count: existsSync(videosDir) ? readdirSync(videosDir).filter(f => f.endsWith('.mp4')).length : 0, sizeMb: Math.round(dirSize(videosDir) / 1048576) },
    workDirMb: Math.round(dirSize(join(dataDir, 'work')) / 1048576),
    backup: { dir: backupDir, copies: copies.length, lastAt: last, lastAgeHours: last ? Math.round((at - last) / 360_000) / 10 : null },
  };
}
