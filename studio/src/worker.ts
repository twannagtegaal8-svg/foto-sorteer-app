import { hostname } from 'node:os';
import { loadConfig } from './config.ts';
import { openDataDb, logEvent, now } from './db.ts';
import { claim, complete, fail, heartbeat, type Job } from './queue.ts';
import { runJob } from './jobs.ts';
import { schedulerTick } from './scheduler.ts';
import { getProvider } from './providers/index.ts';
import { configureMedia, killAllChildren } from './media.ts';
import type { Env } from './agents.ts';

/**
 * The background worker. It is a separate process from the web server, so the agents keep working when no browser is open
 * and when the server restarts. Start it with `npm run worker` (or `npm start`, which runs both).
 */
export async function main(): Promise<void> {
  const cfg = loadConfig();
  const db = openDataDb(cfg.dataDir);
  configureMedia(cfg);
  const workerId = `${hostname()}-${process.pid}`;
  const running = new Map<number, Promise<void>>();
  let stopping = false;

  // One worker per data directory: anything still marked running was left behind by a previous run.
  db.prepare("UPDATE jobs SET status = 'queued', locked_by = NULL, locked_until = NULL WHERE status = 'running'").run();
  db.prepare("UPDATE agents SET status = 'idle', current_task_id = NULL, current_production_id = NULL, activity = NULL WHERE status IN ('working','error')").run();
  logEvent(db, `Worker gestart (${cfg.workerConcurrency} taken tegelijk)`, { level: 'info' });
  console.log(`[studio-worker] gestart, data in ${cfg.dataDir}`);

  const env = (): Env => ({ cfg, db, provider: getProvider(cfg, db) });

  const exec = async (job: Job): Promise<void> => {
    const beat = setInterval(() => heartbeat(db, job.id, workerId, 3 * 60_000), 30_000);
    try { await runJob(env(), job); complete(db, job.id); }
    catch (e) { console.error(`[studio-worker] job ${job.id} (${job.type}) faalde:`, e instanceof Error ? e.message : e); fail(db, job.id, e instanceof Error ? e.message : String(e), 20_000); }
    finally { clearInterval(beat); }
  };

  let lastTick = 0;
  const stop = (): void => { if (!stopping) { stopping = true; console.log('[studio-worker] stopt zodra lopende taken klaar zijn'); } };
  process.on('SIGINT', stop); process.on('SIGTERM', stop); process.on('SIGBREAK', stop);
  process.on('message', m => { if (m === 'stop') stop(); }); // sent by `npm start` (works on Windows, where SIGTERM does not exist)
  process.on('disconnect', stop); // the supervisor died: finish the running jobs and stop, instead of running on as an orphan

  while (!stopping) {
    try {
      db.prepare("INSERT INTO meta (key, value) VALUES ('worker_heartbeat', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value").run(String(now()));
      if (now() - lastTick > 15_000) { lastTick = now(); schedulerTick(env()); }
      while (running.size < cfg.workerConcurrency && !stopping) {
        const job = claim(db, workerId, 3 * 60_000);
        if (!job) break;
        const p = exec(job).finally(() => running.delete(job.id));
        running.set(job.id, p);
      }
    } catch (e) { console.error('[studio-worker] lusfout:', e); }
    await new Promise(r => setTimeout(r, 800));
  }
  await Promise.race([Promise.allSettled([...running.values()]), new Promise(r => setTimeout(r, 30_000).unref())]);
  if (running.size) { killAllChildren(); console.log('[studio-worker] lopende ffmpeg-processen gestopt; de taken worden bij de volgende start opnieuw ingepland'); }
  db.close();
}

if (import.meta.main) { await main(); process.exit(0); }
