import { spawn } from 'node:child_process';
import { execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { createReadStream } from 'node:fs';

export interface RunResult { code: number; stdout: string; stderr: string }

/** Runs a program without a shell and without blocking the event loop. */
export function run(cmd: string, args: string[], opts: { timeoutMs?: number } = {}): Promise<RunResult> {
  return new Promise((resolve, reject) => {
    const p = spawn(cmd, args, { stdio: ['ignore', 'pipe', 'pipe'] });
    let stdout = '', stderr = '';
    p.stdout.on('data', d => { if (stdout.length < 2_000_000) stdout += d; });
    p.stderr.on('data', d => { if (stderr.length < 2_000_000) stderr += d; });
    const timer = setTimeout(() => { p.kill('SIGKILL'); reject(new Error(`${cmd} duurde te lang`)); }, opts.timeoutMs ?? 300_000);
    p.on('error', e => { clearTimeout(timer); reject(e); });
    p.on('close', code => { clearTimeout(timer); resolve({ code: code ?? -1, stdout, stderr }); });
  });
}

export async function ffmpeg(bin: string, args: string[], timeoutMs = 300_000): Promise<void> {
  const r = await run(bin, ['-hide_banner', '-loglevel', 'error', '-y', ...args], { timeoutMs });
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
  const r = await run(bin, ['-hide_banner', '-nostats', '-i', file, '-vn', '-af', 'volumedetect', '-f', 'null', '-']);
  const m = /mean_volume:\s*(-?[\d.]+|-inf) dB/.exec(r.stderr);
  return m ? (m[1] === '-inf' ? -91 : Number(m[1])) : null;
}

/** Average brightness (0-255) of a few frames, to catch a black video. */
export async function averageLuma(bin: string, file: string): Promise<number> {
  const r = await run(bin, ['-hide_banner', '-nostats', '-i', file, '-vf', 'fps=1,scale=108:-1,signalstats,metadata=print:key=lavfi.signalstats.YAVG', '-an', '-f', 'null', '-']);
  const vals = [...r.stderr.matchAll(/YAVG=([\d.]+)/g)].map(m => Number(m[1]));
  return vals.length ? vals.reduce((a, b) => a + b, 0) / vals.length : 0;
}

export function sha256File(file: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const h = createHash('sha256');
    createReadStream(file).on('data', d => h.update(d)).on('end', () => resolve(h.digest('hex'))).on('error', reject);
  });
}

/** Finds a bold sans font once. FONT_PATH overrides. */
let fontCache: string | undefined;
export function findFont(): string {
  if (fontCache) return fontCache;
  const candidates = [process.env.FONT_PATH ?? ''];
  try { candidates.push(execFileSync('fc-match', ['-f', '%{file}', 'Inter:bold'], { encoding: 'utf8' })); } catch { /* fontconfig missing */ }
  candidates.push(
    '/usr/share/fonts/opentype/inter/Inter-Bold.otf', '/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf',
    '/usr/share/fonts/truetype/liberation/LiberationSans-Bold.ttf', '/Library/Fonts/Arial Bold.ttf', 'C:/Windows/Fonts/arialbd.ttf',
  );
  const f = candidates.find(c => c && existsSync(c));
  if (!f) throw new Error('Geen lettertype gevonden. Zet FONT_PATH naar een .ttf/.otf-bestand.');
  return (fontCache = f);
}
