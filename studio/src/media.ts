import { spawn, type ChildProcess } from 'node:child_process';
import { existsSync, statfsSync } from 'node:fs';
import { freemem, setPriority } from 'node:os';
import { join } from 'node:path';
import { createHash } from 'node:crypto';
import { createReadStream } from 'node:fs';

export interface RunResult { code: number; stdout: string; stderr: string }

/**
 * Limits for the heavy programs (ffmpeg). A 1080x1920 encode needs a few hundred MB, so on a 4 GB server only one runs at a time,
 * with a low priority, and a render waits while memory is short. The worker calls configureMedia() once at start-up.
 */
export interface MediaLimits { parallel: number; threads: number; nice: number; minFreeMemMb: number }
export const mediaLimits: MediaLimits = { parallel: 1, threads: 2, nice: 10, minFreeMemMb: 350 };

export function configureMedia(cfg: { ffmpegParallel: number; ffmpegThreads: number; ffmpegNice: number; minFreeMemMb: number }): void {
  mediaLimits.parallel = cfg.ffmpegParallel;
  mediaLimits.threads = cfg.ffmpegThreads;
  mediaLimits.nice = cfg.ffmpegNice;
  mediaLimits.minFreeMemMb = cfg.minFreeMemMb;
}

let busy = 0;
const waiting: (() => void)[] = [];
async function acquireSlot(): Promise<void> {
  if (busy < mediaLimits.parallel) { busy++; return; }
  await new Promise<void>(resolve => waiting.push(resolve));
}
function releaseSlot(): void {
  const next = waiting.shift();
  if (next) next(); // the slot passes straight to the next in line
  else busy--;
}

const children = new Set<ChildProcess>();
/** Stops every program the studio started (used when the worker shuts down, so no ffmpeg is left behind). */
export function killAllChildren(): void { for (const c of children) { try { c.kill('SIGKILL'); } catch { /* already gone */ } } }

const sleep = (ms: number): Promise<void> => new Promise(r => setTimeout(r, ms));

/** Waits (up to timeoutMs) until at least minMb of memory is available. Returns false when it gave up waiting; the caller goes on anyway. */
export async function waitForMemory(minMb: number, opts: { freeMb?: () => number; pollMs?: number; timeoutMs?: number } = {}): Promise<boolean> {
  if (minMb <= 0) return true;
  const freeMb = opts.freeMb ?? ((): number => freemem() / 1048576); // MemAvailable on Linux
  const until = Date.now() + (opts.timeoutMs ?? 120_000);
  while (freeMb() < minMb) {
    if (Date.now() >= until) return false;
    await sleep(opts.pollMs ?? 2000);
  }
  return true;
}

/** Throws when the disk that holds `dir` has less than minMb free. A full disk would corrupt the database as well. */
export function assertDiskSpace(dir: string, minMb: number): void {
  if (minMb <= 0) return;
  const st = statfsSync(dir);
  const freeMb = Math.floor((st.bavail * st.bsize) / 1048576);
  if (freeMb < minMb) throw new Error(`Te weinig schijfruimte: ${freeMb} MB vrij, minimaal ${minMb} MB nodig. Ruim oude video's of back-ups op.`);
}

/** Runs a program without a shell and without blocking the event loop. `heavy` programs wait for a free slot and run at low priority. */
export async function run(cmd: string, args: string[], opts: { timeoutMs?: number; heavy?: boolean } = {}): Promise<RunResult> {
  if (opts.heavy) {
    await acquireSlot();
    try { await waitForMemory(mediaLimits.minFreeMemMb); return await spawnOnce(cmd, args, opts.timeoutMs, mediaLimits.nice); }
    finally { releaseSlot(); }
  }
  return spawnOnce(cmd, args, opts.timeoutMs);
}

function spawnOnce(cmd: string, args: string[], timeoutMs = 300_000, nice?: number): Promise<RunResult> {
  return new Promise((resolve, reject) => {
    const p = spawn(cmd, args, { stdio: ['ignore', 'pipe', 'pipe'] });
    children.add(p);
    if (nice && p.pid) { try { setPriority(p.pid, nice); } catch { /* not allowed on this system: run at normal priority */ } }
    let stdout = '', stderr = '';
    p.stdout.on('data', d => { if (stdout.length < 2_000_000) stdout += d; });
    p.stderr.on('data', d => { if (stderr.length < 2_000_000) stderr += d; });
    const timer = setTimeout(() => { p.kill('SIGKILL'); reject(new Error(`${cmd} duurde te lang`)); }, timeoutMs);
    p.on('error', e => { clearTimeout(timer); children.delete(p); reject(e); });
    p.on('close', code => { clearTimeout(timer); children.delete(p); resolve({ code: code ?? -1, stdout, stderr }); });
  });
}

export async function ffmpeg(bin: string, args: string[], timeoutMs = 300_000): Promise<void> {
  const r = await run(bin, ['-hide_banner', '-loglevel', 'error', '-y', ...args], { timeoutMs, heavy: true });
  if (r.code !== 0) throw new Error(`ffmpeg faalde: ${r.stderr.trim().split('\n').slice(-4).join(' | ')}`);
}

export interface Probe { width: number; height: number; duration: number; fps: number; hasAudio: boolean; hasVideo: boolean; size: number }

export async function probe(bin: string, file: string): Promise<Probe> {
  const r = await run(bin, ['-v', 'error', '-print_format', 'json', '-show_streams', '-show_format', file]);
  if (r.code !== 0) throw new Error(`ffprobe faalde: ${r.stderr.trim()}`);
  const j = JSON.parse(r.stdout) as { streams: { codec_type: string; width?: number; height?: number; r_frame_rate?: string }[]; format: { duration?: string; size?: string } };
  const v = j.streams.find(s => s.codec_type === 'video');
  const [a, b] = (v?.r_frame_rate ?? '0/1').split('/').map(Number);
  return {
    width: v?.width ?? 0, height: v?.height ?? 0, duration: Number(j.format.duration ?? 0), fps: b ? a / b : 0,
    hasAudio: j.streams.some(s => s.codec_type === 'audio'), hasVideo: !!v, size: Number(j.format.size ?? 0),
  };
}

/** Mean volume in dB of the audio track (volumedetect). */
export async function meanVolume(bin: string, file: string): Promise<number | null> {
  const r = await run(bin, ['-hide_banner', '-nostats', '-i', file, '-vn', '-af', 'volumedetect', '-f', 'null', '-'], { heavy: true });
  const m = /mean_volume:\s*(-?[\d.]+|-inf) dB/.exec(r.stderr);
  return m ? (m[1] === '-inf' ? -91 : Number(m[1])) : null;
}

/** Average brightness (0-255) of a few frames, to catch a black video. */
export async function averageLuma(bin: string, file: string): Promise<number> {
  const r = await run(bin, ['-hide_banner', '-nostats', '-i', file, '-vf', 'fps=1,scale=108:-1,signalstats,metadata=print:key=lavfi.signalstats.YAVG', '-an', '-f', 'null', '-'], { heavy: true });
  const vals = [...r.stderr.matchAll(/YAVG=([\d.]+)/g)].map(m => Number(m[1]));
  return vals.length ? vals.reduce((a, b) => a + b, 0) / vals.length : 0;
}

export function sha256File(file: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const h = createHash('sha256');
    createReadStream(file).on('data', d => h.update(d)).on('end', () => resolve(h.digest('hex'))).on('error', reject);
  });
}

/** The bold brand font that ships with the studio (Instrument Sans, SIL Open Font License), so rendering never depends on fonts installed on the server. */
export const BUNDLED_FONT = join(import.meta.dirname, '..', 'assets', 'fonts', 'InstrumentSans-Bold.ttf');

/** Finds the bold font for the video text once. FONT_PATH overrides; otherwise the bundled font is used. */
let fontCache: string | undefined;
export function findFont(): string {
  if (fontCache) return fontCache;
  const candidates = [process.env.FONT_PATH ?? '', BUNDLED_FONT, '/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf', '/usr/share/fonts/truetype/liberation/LiberationSans-Bold.ttf', 'C:/Windows/Fonts/arialbd.ttf'];
  const f = candidates.find(c => c && existsSync(c));
  if (!f) throw new Error('Geen lettertype gevonden. Zet FONT_PATH naar een .ttf/.otf-bestand.');
  return (fontCache = f);
}
