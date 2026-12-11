import { spawn, type ChildProcess } from 'node:child_process';
import { join } from 'node:path';

/** Runs the web server and the worker as two separate processes and restarts either one if it crashes. */
const here = import.meta.dirname;
const children = new Map<string, ChildProcess>();
let stopping = false;

function launch(name: 'server' | 'worker'): void {
  const child = spawn(process.execPath, ['--no-warnings', join(here, `${name}.ts`)], { stdio: 'inherit' });
  children.set(name, child);
  child.on('exit', code => {
    children.delete(name);
    if (stopping) return;
    console.error(`[studio] ${name} stopte (code ${code}); opnieuw starten over 2 s`);
    setTimeout(() => launch(name), 2000);
  });
}
launch('server'); launch('worker');
for (const sig of ['SIGINT', 'SIGTERM'] as const) process.on(sig, () => { stopping = true; for (const c of children.values()) c.kill(sig); setTimeout(() => process.exit(0), 5000).unref(); });
