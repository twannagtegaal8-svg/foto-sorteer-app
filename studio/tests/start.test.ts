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

test('wordt het hoofdproces hard gedood, dan stoppen server en worker zichzelf (geen wezen achter)', { skip: process.platform === 'win32' }, async () => {
  const { execFileSync } = await import('node:child_process');
  const dir = mkdtempSync(join(tmpdir(), 'studio-orphan-'));
  const port = 20_000 + Math.floor(Math.random() * 20_000);
  const sup = spawn(process.execPath, ['--no-warnings', join(import.meta.dirname, '..', 'src', 'start.ts')], {
    env: { ...process.env, STUDIO_DATA_DIR: dir, STUDIO_PORT: String(port) }, stdio: ['ignore', 'pipe', 'pipe'],
  });
  let out = '';
  sup.stdout.on('data', d => { out += d; }); sup.stderr.on('data', d => { out += d; });
  let kids: number[] = [];
  try {
    const t0 = Date.now();
    while (!/luistert op/.test(out) || !/gestart/.test(out)) { if (Date.now() - t0 > 20_000) throw new Error('niet gestart: ' + out); await new Promise(r => setTimeout(r, 200)); }
    kids = execFileSync('pgrep', ['-P', String(sup.pid)]).toString().trim().split('\n').map(Number);
    assert.equal(kids.length, 2, 'server en worker');
    sup.kill('SIGKILL');
    const alive = (pid: number): boolean => { try { process.kill(pid, 0); return true; } catch { return false; } };
    const t1 = Date.now();
    while (kids.some(alive)) { if (Date.now() - t1 > 40_000) throw new Error('kindprocessen draaien nog na het doden van het hoofdproces'); await new Promise(r => setTimeout(r, 300)); }
  } finally {
    sup.kill('SIGKILL');
    for (const k of kids) { try { process.kill(k, 'SIGKILL'); } catch { /* al weg */ } }
    rmSync(dir, { recursive: true, force: true });
  }
});
