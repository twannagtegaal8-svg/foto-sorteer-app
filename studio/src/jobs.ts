import { runAnalytics, type Env } from './agents.ts';
import { logEvent, now, tx } from './db.ts';
import type { Job } from './queue.ts';
import { handleAgentJob } from './orchestrator.ts';
import { publishJob } from './publisher.ts';

/** Executes one claimed job. Throwing means "try again later"; the queue handles the retries. */
export async function runJob(env: Env, job: Job): Promise<void> {
  if (job.type === 'agent_task') return handleAgentJob(env, job);
  if (job.type === 'publish') return publishJob(env, Number(job.payload.publicationId));
  if (job.type === 'analytics') {
    const { db } = env;
    const taskId = Number(db.prepare("INSERT INTO tasks (production_id, agent_key, status, started_at, created_at) VALUES (NULL, 'analytics_agent', 'running', ?, ?)").run(now(), now()).lastInsertRowid);
    db.prepare("UPDATE agents SET status = 'working', current_task_id = ?, activity = 'Beslissingen en resultaten analyseren', last_active = ? WHERE key = 'analytics_agent'").run(taskId, now());
    try {
      const summary = await runAnalytics(env, m => logEvent(db, m, { agent: 'analytics_agent' }));
      tx(db, () => {
        db.prepare("UPDATE tasks SET status = 'done', summary = ?, finished_at = ? WHERE id = ?").run(summary, now(), taskId);
        db.prepare("UPDATE agents SET status = 'idle', current_task_id = NULL, activity = NULL, last_active = ?, tasks_done = tasks_done + 1 WHERE key = 'analytics_agent'").run(now());
        logEvent(db, `Analytics Agent: ${summary}`, { agent: 'analytics_agent', level: 'ok' });
      });
    } catch (e) {
      db.prepare("UPDATE tasks SET status = 'failed', error = ?, finished_at = ? WHERE id = ?").run(String(e).slice(0, 300), now(), taskId);
      db.prepare("UPDATE agents SET status = 'error', current_task_id = NULL, tasks_failed = tasks_failed + 1 WHERE key = 'analytics_agent'").run();
      throw e;
    }
    return;
  }
  throw new Error(`Onbekend jobtype: ${job.type}`);
}
