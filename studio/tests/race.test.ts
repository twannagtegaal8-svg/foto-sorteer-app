import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

/** Starts `n` node processes at the same moment (a shared start time) and returns what each printed. */
async function together(n: number, code: (dir: string) => string, dir: string): Promise<string[]> {
  const startAt = Date.now() + 1500;
  const script = `const t=${startAt};while(Date.now()<t){}\n${code(dir)}`;
  const outs = await Promise.all(Array.from({ length: n }, () => new Promise<string>((resolve, reject) => {
    const p = spawn(process.execPath, ['--no-warnings', '--input-type=module', '-e', script], { cwd: join(import.meta.dirname, '..'), stdio: ['ignore', 'pipe', 'pipe'] });
    let out = '', err = '';
    p.stdout.on('data', d => out += d); p.stderr.on('data', d => err += d);
    p.on('close', c => c === 0 ? resolve(out.trim()) : reject(new Error(`exit ${c}: ${err.split('\n').slice(-4).join(' | ')}`)));
  })));
  return outs;
}

test('server en worker die tegelijk voor het eerst starten krijgen dezelfde secret.key', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'studio-race-'));
  try {
    const outs = await together(6, d => `import { loadConfig } from './src/config.ts'; console.log(loadConfig({}, { dataDir: ${JSON.stringify(d)} }).secret.toString('hex'));`, dir);
    assert.equal(new Set(outs).size, 1, `alle processen moeten dezelfde sleutel gebruiken, kregen ${new Set(outs).size} verschillende`);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('server en worker die tegelijk een lege database aanmaken lopen niet vast op de migraties', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'studio-race-'));
  try {
    const outs = await together(6, d => `import { openDataDb } from './src/db.ts'; const db = openDataDb(${JSON.stringify(d)}); console.log(db.prepare('SELECT COUNT(*) AS n FROM agents').get().n); db.close();`, dir);
    assert.deepEqual([...new Set(outs)], ['12']);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});
