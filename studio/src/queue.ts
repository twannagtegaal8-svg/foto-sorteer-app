import { now, tx, parseJson, type Db } from './db.ts';

export interface Job { id: number; type: string; payload: Record<string, unknown>; attempts: number; maxAttempts: number }

/** Adds a job. With a uniqueKey a second job with the same key is ignored (returns null). */
export function enqueue(db: Db, type: string, payload: Record<string, unknown>, opts: { runAt?: number; maxAttempts?: number; uniqueKey?: string } = {}): number | null {
  try {
    return Number(db.prepare('INSERT INTO jobs (type, payload, run_at, max_attempts, created_at, unique_key) VALUES (?, ?, ?, ?, ?, ?)')
      .run(type, JSON.stringify(payload), opts.runAt ?? now(), opts.maxAttempts ?? 3, now(), opts.uniqueKey ?? null).lastInsertRowid);
  } catch (e) {
    if (String((e as Error).message).includes('UNIQUE')) return null;
    throw e;
  }
}

/** Takes the next ready job (or one whose worker died: its lock ran out). Safe with several workers. */
export function claim(db: Db, workerId: string, lockMs = 10 * 60_000, at = now()): Job | null {
  return tx(db, () => {
    const row = db.prepare(`SELECT id, type, payload, attempts, max_attempts FROM jobs
      WHERE (status = 'queued' AND run_at <= ?) OR (status = 'running' AND locked_until < ?)
      ORDER BY run_at, id LIMIT 1`).get(at, at) as { id: number; type: string; payload: string; attempts: number; max_attempts: number } | undefined;
    if (!row) return null;
    if (row.attempts >= row.max_attempts) {
      db.prepare("UPDATE jobs SET status = 'failed', last_error = COALESCE(last_error, 'worker is gestopt tijdens de taak') WHERE id = ?").run(row.id);
      return null;
    }
    db.prepare("UPDATE jobs SET status = 'running', attempts = attempts + 1, locked_by = ?, locked_until = ? WHERE id = ?").run(workerId, at + lockMs, row.id);
    return { id: row.id, type: row.type, payload: parseJson(row.payload, {}), attempts: row.attempts + 1, maxAttempts: row.max_attempts };
  });
}

export function heartbeat(db: Db, id: number, workerId: string, lockMs = 10 * 60_000, at = now()): void {
  db.prepare("UPDATE jobs SET locked_until = ? WHERE id = ? AND locked_by = ? AND status = 'running'").run(at + lockMs, id, workerId);
}

export function complete(db: Db, id: number): void {
  db.prepare("UPDATE jobs SET status = 'done', locked_by = NULL, locked_until = NULL WHERE id = ?").run(id);
}

/** Puts the job back for a retry later, or gives up when it has used all its attempts. */
export function fail(db: Db, id: number, error: string, retryDelayMs = 30_000, at = now()): void {
  const row = db.prepare('SELECT attempts, max_attempts FROM jobs WHERE id = ?').get(id) as { attempts: number; max_attempts: number } | undefined;
  if (!row) return;
  if (row.attempts >= row.max_attempts) db.prepare("UPDATE jobs SET status = 'failed', last_error = ?, locked_by = NULL, locked_until = NULL WHERE id = ?").run(error.slice(0, 500), id);
  else db.prepare("UPDATE jobs SET status = 'queued', run_at = ?, last_error = ?, locked_by = NULL, locked_until = NULL WHERE id = ?").run(at + retryDelayMs, error.slice(0, 500), id);
}
