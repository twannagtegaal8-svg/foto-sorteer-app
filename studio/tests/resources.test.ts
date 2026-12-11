import { test } from 'node:test';
import assert from 'node:assert/strict';
import { run, mediaLimits, configureMedia, killAllChildren, assertDiskSpace, waitForMemory } from '../src/media.ts';
import { loadConfig } from '../src/config.ts';
import { tempDb } from './helpers.ts';

const node = process.execPath;
/** A fake "ffmpeg" that records when it ran: prints "start end" in ms. */
const sleeper = (ms: number): string[] => ['-e', `const s=Date.now();setTimeout(()=>console.log(s+' '+Date.now()),${ms})`];
const span = (out: string): { s: number; e: number } => { const [s, e] = out.trim().split(' ').map(Number); return { s, e }; };

test('zware programma\'s (ffmpeg) draaien één voor één als de limiet 1 is', async () => {
  configureMedia({ ffmpegParallel: 1, ffmpegThreads: 2, ffmpegNice: 0, minFreeMemMb: 0 });
  const rs = await Promise.all([1, 2, 3].map(() => run(node, sleeper(250), { heavy: true })));
  const spans = rs.map(r => span(r.stdout)).sort((a, b) => a.s - b.s);
  for (let i = 1; i < spans.length; i++) assert.ok(spans[i].s >= spans[i - 1].e - 5, `taak ${i} startte voordat de vorige klaar was`);
});

test('met limiet 2 draaien er twee tegelijk, nooit drie', async () => {
  configureMedia({ ffmpegParallel: 2, ffmpegThreads: 2, ffmpegNice: 0, minFreeMemMb: 0 });
  const rs = await Promise.all([1, 2, 3, 4].map(() => run(node, sleeper(250), { heavy: true })));
  const spans = rs.map(r => span(r.stdout));
  let max = 0;
  for (const a of spans) max = Math.max(max, spans.filter(b => b.s < a.e - 5 && b.e > a.s + 5).length);
  assert.equal(max, 2);
});

test('lichte programma\'s (ffprobe) wachten niet op de ffmpeg-limiet', async () => {
  configureMedia({ ffmpegParallel: 1, ffmpegThreads: 2, ffmpegNice: 0, minFreeMemMb: 0 });
  const heavy = run(node, sleeper(400), { heavy: true });
  const t0 = Date.now();
  await run(node, ['-e', '1']);
  assert.ok(Date.now() - t0 < 300, 'een lichte taak mag niet achter een zware wachten');
  await heavy;
});

test('ffmpeg krijgt een lagere prioriteit zodat de webserver en SSH niet vastlopen', async () => {
  configureMedia({ ffmpegParallel: 1, ffmpegThreads: 2, ffmpegNice: 10, minFreeMemMb: 0 });
  const r = await run(node, ['-e', 'console.log(require("node:os").getPriority())'], { heavy: true });
  assert.ok(Number(r.stdout.trim()) >= 10, `verwacht prioriteit >= 10, kreeg ${r.stdout.trim()}`);
});

test('configureMedia neemt de waarden uit de configuratie over', () => {
  const { dir, cleanup } = tempDb();
  const cfg = loadConfig({ STUDIO_FFMPEG_PARALLEL: '2', STUDIO_FFMPEG_THREADS: '3', STUDIO_FFMPEG_NICE: '15', STUDIO_MIN_FREE_MEM_MB: '500' }, { dataDir: dir });
  configureMedia(cfg);
  assert.deepEqual({ p: mediaLimits.parallel, t: mediaLimits.threads, n: mediaLimits.nice, m: mediaLimits.minFreeMemMb }, { p: 2, t: 3, n: 15, m: 500 });
  assert.throws(() => loadConfig({ STUDIO_FFMPEG_PARALLEL: '0' }, { dataDir: dir }), /STUDIO_FFMPEG_PARALLEL/);
  assert.throws(() => loadConfig({ STUDIO_FFMPEG_NICE: '40' }, { dataDir: dir }), /STUDIO_FFMPEG_NICE/);
  cleanup();
});

test('killAllChildren stopt lopende ffmpeg-processen (bij afsluiten blijven er geen wezen achter)', async () => {
  configureMedia({ ffmpegParallel: 1, ffmpegThreads: 2, ffmpegNice: 0, minFreeMemMb: 0 });
  const p = run(node, ['-e', 'setTimeout(()=>{},30000)'], { heavy: true, timeoutMs: 60_000 });
  await new Promise(r => setTimeout(r, 300));
  const t0 = Date.now();
  killAllChildren();
  const r = await p;
  assert.notEqual(r.code, 0);
  assert.ok(Date.now() - t0 < 5000);
});

test('een proces dat te lang duurt wordt gestopt en geeft zijn plek in de wachtrij vrij', async () => {
  configureMedia({ ffmpegParallel: 1, ffmpegThreads: 2, ffmpegNice: 0, minFreeMemMb: 0 });
  await assert.rejects(run(node, ['-e', 'setTimeout(()=>{},30000)'], { heavy: true, timeoutMs: 300 }), /te lang/);
  const r = await run(node, ['-e', 'console.log("ok")'], { heavy: true });
  assert.equal(r.stdout.trim(), 'ok');
});

test('assertDiskSpace weigert een render als er te weinig schijfruimte is', () => {
  const { dir, cleanup } = tempDb();
  assertDiskSpace(dir, 0);
  assert.throws(() => assertDiskSpace(dir, 100_000_000), /schijfruimte/);
  cleanup();
});

test('waitForMemory wacht tot er genoeg geheugen vrij is, en geeft na de wachttijd toch door', async () => {
  let free = 100;
  setTimeout(() => { free = 900; }, 120);
  const t0 = Date.now();
  assert.equal(await waitForMemory(500, { freeMb: () => free, pollMs: 30, timeoutMs: 2000 }), true);
  assert.ok(Date.now() - t0 >= 100);
  assert.equal(await waitForMemory(500, { freeMb: () => 100, pollMs: 20, timeoutMs: 100 }), false, 'na de wachttijd gaat het toch door (false = er was te weinig)');
  assert.equal(await waitForMemory(0, { freeMb: () => 0, pollMs: 20, timeoutMs: 100 }), true, 'drempel 0 = uit');
});
