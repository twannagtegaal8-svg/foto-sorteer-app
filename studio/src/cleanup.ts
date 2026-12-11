import { existsSync, readdirSync, rmSync, statSync } from 'node:fs';
import { join } from 'node:path';
import type { Db } from './db.ts';

function sizeOf(dir: string): number {
  let total = 0;
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    const p = join(dir, e.name);
    total += e.isDirectory() ? sizeOf(p) : statSync(p).size;
  }
  return total;
}

/**
 * Removes the scratch files (scene clips, music, intermediate renders) of productions that are finished or cancelled and
 * older than `days`. The final video lives in data/videos and is never touched; productions that are running or waiting
 * for approval keep their work folder because a change request continues from it.
 */
export function cleanupWorkDirs(db: Db, dataDir: string, days = 14, at = Date.now()): { removed: number; freedBytes: number } {
  const work = join(dataDir, 'work');
  if (!existsSync(work)) return { removed: 0, freedBytes: 0 };
  let removed = 0, freedBytes = 0;
  for (const name of readdirSync(work)) {
    const m = /^p(\d+)$/.exec(name);
    if (!m) continue;
    const row = db.prepare('SELECT status, updated_at FROM productions WHERE id = ?').get(Number(m[1])) as { status: string; updated_at: number } | undefined;
    const finished = !row || row.status === 'done' || row.status === 'cancelled';
    if (!finished || (row && at - row.updated_at < days * 24 * 3600_000)) continue;
    const dir = join(work, name);
    freedBytes += sizeOf(dir);
    rmSync(dir, { recursive: true, force: true });
    removed++;
  }
  return { removed, freedBytes };
}
