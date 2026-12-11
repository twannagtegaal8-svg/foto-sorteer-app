import { logEvent, now, parseJson, tx, AGENTS, type Db } from './db.ts';
import { enqueue, type Job } from './queue.ts';
import { AGENT_FNS, PIPELINE, type Env, type Stage } from './agents.ts';
import type { ProductionContext } from './types.ts';

export const MAX_AUTO_REVISIONS = 2;
const agentName = (key: string): string => AGENTS.find(a => a.key === key)?.name ?? key;

interface ProductionDbRow { id: number; topic: string | null; status: string; stage: string; context: string; revision: number; feedback: string | null; source: string }

/** Starts a new video production: the orchestrator hands it to the first agent. */
export function startProduction(db: Db, opts: { topic?: string; source?: 'manual' | 'autopilot' } = {}): number {
  return tx(db, () => {
    const t = now();
    const id = Number(db.prepare("INSERT INTO productions (topic, status, stage, source, created_at, updated_at) VALUES (?, 'running', ?, ?, ?, ?)")
      .run(opts.topic?.trim().slice(0, 120) || null, PIPELINE[0], opts.source ?? 'manual', t, t).lastInsertRowid);
    logEvent(db, `Nieuwe productie #${id}${opts.topic ? ` over "${opts.topic.trim().slice(0, 60)}"` : ''} gestart (${opts.source === 'autopilot' ? 'autopilot' : 'handmatig'})`, { production: id });
    enqueueStage(db, id, PIPELINE[0]);
    return id;
  });
}

/** Queues the work of one agent for one production. */
export function enqueueStage(db: Db, productionId: number, stage: Stage): number {
  const rev = (db.prepare('SELECT revision FROM productions WHERE id = ?').get(productionId) as { revision: number }).revision;
  const taskId = Number(db.prepare("INSERT INTO tasks (production_id, agent_key, status, revision, created_at) VALUES (?, ?, 'queued', ?, ?)").run(productionId, stage, rev, now()).lastInsertRowid);
  enqueue(db, 'agent_task', { productionId, agent: stage, taskId }, { maxAttempts: 2, uniqueKey: `task-${taskId}` });
  db.prepare('UPDATE productions SET stage = ?, updated_at = ? WHERE id = ?').run(stage, now(), productionId);
  return taskId;
}

export function cancelProduction(db: Db, id: number): boolean {
  const r = db.prepare("UPDATE productions SET status = 'cancelled', updated_at = ? WHERE id = ? AND status = 'running'").run(now(), id);
  if (r.changes) logEvent(db, `Productie #${id} geannuleerd`, { production: id, level: 'warn' });
  return r.changes > 0;
}

/** Runs one queued agent task and then lets the orchestrator decide what happens next. */
export async function handleAgentJob(env: Env, job: Job): Promise<void> {
  const { db } = env;
  const { productionId, agent, taskId } = job.payload as { productionId: number; agent: Stage; taskId: number };
  const prod = db.prepare('SELECT * FROM productions WHERE id = ?').get(productionId) as ProductionDbRow | undefined;
  if (!prod || prod.status !== 'running' || !AGENT_FNS[agent]) {
    db.prepare("UPDATE tasks SET status = 'failed', error = 'overgeslagen: productie loopt niet meer', finished_at = ? WHERE id = ?").run(now(), taskId);
    return;
  }
  const ctx = parseJson<ProductionContext>(prod.context, {});
  tx(db, () => {
    db.prepare("UPDATE tasks SET status = 'running', attempt = attempt + 1, started_at = ?, error = NULL WHERE id = ?").run(now(), taskId);
    db.prepare("UPDATE agents SET status = 'working', current_task_id = ?, current_production_id = ?, activity = ?, last_active = ? WHERE key = ?")
      .run(taskId, productionId, `Productie #${productionId}`, now(), agent);
    logEvent(db, `${agentName(agent)} begint aan productie #${productionId}`, { agent, production: productionId });
  });
  const stageIndex = PIPELINE.indexOf(agent);
  try {
    const result = await AGENT_FNS[agent]({
      env, production: { id: prod.id, topic: prod.topic, revision: prod.revision, feedback: prod.feedback, source: prod.source }, ctx,
      seed: prod.id * 1000 + prod.revision * 37 + stageIndex,
      log: (message, level = 'info') => logEvent(db, message, { agent, production: productionId, level }),
    });
    const merged: ProductionContext = { ...ctx, ...result.patch };
    tx(db, () => {
      db.prepare("UPDATE tasks SET status = 'done', output = ?, summary = ?, finished_at = ? WHERE id = ?").run(JSON.stringify(result.output ?? result.patch), result.summary, now(), taskId);
      db.prepare('UPDATE productions SET context = ?, updated_at = ? WHERE id = ?').run(JSON.stringify(merged), now(), productionId);
      db.prepare("UPDATE agents SET status = 'idle', current_task_id = NULL, current_production_id = NULL, activity = NULL, last_active = ?, tasks_done = tasks_done + 1 WHERE key = ?").run(now(), agent);
      logEvent(db, `${agentName(agent)}: ${result.summary}`, { agent, production: productionId, level: 'ok' });
      advance(db, { ...prod, context: JSON.stringify(merged) }, agent, merged);
    });
  } catch (e) {
    const message = e instanceof Error ? e.message : String(e);
    tx(db, () => {
      db.prepare("UPDATE tasks SET status = 'failed', error = ?, finished_at = ? WHERE id = ?").run(message.slice(0, 500), now(), taskId);
      db.prepare("UPDATE agents SET status = 'error', current_task_id = NULL, current_production_id = NULL, activity = ?, last_active = ?, tasks_failed = tasks_failed + 1 WHERE key = ?").run(message.slice(0, 160), now(), agent);
      logEvent(db, `${agentName(agent)} faalde bij productie #${productionId}: ${message.slice(0, 200)}`, { agent, production: productionId, level: 'error' });
      if (job.attempts >= job.maxAttempts) {
        db.prepare("UPDATE productions SET status = 'failed', error = ?, updated_at = ? WHERE id = ?").run(`${agentName(agent)}: ${message.slice(0, 300)}`, now(), productionId);
        logEvent(db, `Productie #${productionId} is mislukt`, { production: productionId, level: 'error' });
      }
    });
    throw e;
  }
}

/** The orchestrator's decision after an agent finished. */
function advance(db: Db, prod: ProductionDbRow, agent: Stage, ctx: ProductionContext): void {
  const id = prod.id;
  if (agent === 'quality_controller' && ctx.qc && !ctx.qc.passed && prod.revision < MAX_AUTO_REVISIONS) {
    const stages = ctx.qc.issues.map(i => PIPELINE.indexOf(i.fixStage as Stage)).filter(i => i >= 0);
    const back = PIPELINE[Math.min(...stages)];
    const feedback = `Automatische kwaliteitscontrole: ${ctx.qc.issues.map(i => i.message).join('; ')}`;
    db.prepare('UPDATE productions SET revision = revision + 1, feedback = ?, updated_at = ? WHERE id = ?').run(feedback, now(), id);
    logEvent(db, `Kwaliteitscontrole stuurt productie #${id} terug naar ${agentName(back)} (poging ${prod.revision + 2})`, { agent: 'quality_controller', production: id, level: 'warn' });
    enqueueStage(db, id, back);
    return;
  }
  if (agent === 'publishing_manager') {
    db.prepare("UPDATE productions SET status = 'awaiting_approval', stage = 'wacht_op_goedkeuring', updated_at = ? WHERE id = ?").run(now(), id);
    logEvent(db, `Productie #${id} wacht op jouw goedkeuring`, { agent: 'publishing_manager', production: id, level: 'ok' });
    return;
  }
  enqueueStage(db, id, PIPELINE[PIPELINE.indexOf(agent) + 1]);
}
