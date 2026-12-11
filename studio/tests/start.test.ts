import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

test('npm start: server en worker draaien en stoppen netjes op een IPC-bericht (zoals op Windows)', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'studio-start-'));
  const port = 20_000 + Math.floor(Math.random() * 20_000);
  const child = spawn(process.execPath, ['--no-warnings', join(import.meta.dirname, '..', 'src', 'start.ts')], {
    env: { ...process.env, STUDIO_DATA_DIR: dir, STUDIO_PORT: String(port) }, stdio: ['ignore', 'pipe', 'pipe'],
  });
  let out = '';
  child.stdout.on('data', d => { out += d; }); child.stderr.on('data', d => { out += d; });
  try {
    const t0 = Date.now();
    while (!/luistert op/.test(out) || !/gestart/.test(out)) { if (Date.now() - t0 > 20_000) throw new Error('niet gestart: ' + out); await new Promise(r => setTimeout(r, 200)); }
    const r = await fetch(`http://127.0.0.1:${port}/admin`);
    assert.equal(r.status, 200);
    const exited = new Promise<number | null>(res => child.on('exit', c => res(c)));
    child.kill('SIGTERM');
    assert.equal(await Promise.race([exited, new Promise<string>(res => setTimeout(() => res('timeout'), 15_000))]), 0);
    assert.match(out, /stopt zodra lopende taken klaar zijn|stoppen/);
  } finally { child.kill('SIGKILL'); rmSync(dir, { recursive: true, force: true }); }
});
