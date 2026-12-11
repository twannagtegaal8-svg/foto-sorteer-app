import { spawn, type ChildProcess } from 'node:child_process';
import { join } from 'node:path';

/**
 * Runs the web server and the worker as two separate processes and restarts either one if it crashes.
 * Stopping uses an IPC message (not only signals) because Windows cannot deliver SIGTERM: the worker then still
 * finishes the jobs it is running before it exits.
 */
const here = import.meta.dirname;
const children = new Map<string, ChildProcess>();
let stopping = false;

function launch(name: 'server' | 'worker'): void {
  const child = spawn(process.execPath, ['--no-warnings', join(here, `${name}.ts`)], { stdio: ['inherit', 'inherit', 'inherit', 'ipc'] });
  children.set(name, child);
  child.on('exit', code => {
    children.delete(name);
    if (stopping) { if (!children.size) process.exit(0); return; }
    console.error(`[studio] ${name} stopte (code ${code}); opnieuw starten over 2 s`);
    setTimeout(() => launch(name), 2000);
  });
}

function stopAll(): void {
  if (stopping) return;
  stopping = true;
  console.log('[studio] stoppen: lopende taken worden afgerond (maximaal 35 s)');
  for (const c of children.values()) { try { c.send('stop'); } catch { c.kill(); } }
  if (!children.size) process.exit(0);
  setTimeout(() => { for (const c of children.values()) c.kill(); process.exit(0); }, 35_000).unref();
}

launch('server'); launch('worker');
for (const sig of ['SIGINT', 'SIGTERM', 'SIGBREAK'] as const) process.on(sig, stopAll);
