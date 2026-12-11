import { writeFileSync, mkdirSync, renameSync } from 'node:fs';
import { join } from 'node:path';
import { ffmpeg, findFont, mediaLimits } from './media.ts';
import type { Scene } from './types.ts';

export const W = 1080, H = 1920, FPS = 30;

/** Word-wraps `text` into lines of at most `max` characters. */
export function wrap(text: string, max: number): string[] {
  const lines: string[] = [];
  let cur = '';
  for (const w of text.split(/\s+/).filter(Boolean)) {
    if (cur && (cur + ' ' + w).length > max) { lines.push(cur); cur = w; } else cur = cur ? cur + ' ' + w : w;
  }
  if (cur) lines.push(cur);
  return lines;
}

const hex = (c: string): string => '0x' + c.replace('#', '');
const q = (p: string): string => p.replace(/\\/g, '/').replace(/:/g, '\\:').replace(/'/g, "\\'");

/** drawtext reading its text from a file, so quotes and colons in Dutch text never break the filter. */
function drawText(workDir: string, name: string, text: string, opts: { size: number; color: string; y: string; x?: string; alpha?: string; extra?: string }): string {
  const file = join(workDir, `${name}.txt`);
  writeFileSync(file, text, 'utf8');
  return `drawtext=fontfile='${q(findFont())}':textfile='${q(file)}':reload=0:fontsize=${opts.size}:fontcolor=${opts.color}:x='${opts.x ?? '(w-text_w)/2'}':y='${opts.y}'${opts.alpha ? `:alpha='${opts.alpha}'` : ''}${opts.extra ? ':' + opts.extra : ''}`;
}

/** Renders one scene (background, brand mark, headline, progress bar) to an mp4 without sound or subtitles. */
export async function renderScene(bin: string, scene: Scene, out: string, workDir: string, startAt: number, total: number): Promise<void> {
  mkdirSync(workDir, { recursive: true });
  const p = scene.palette;
  const d = scene.seconds;
  const lines = wrap(scene.headline, scene.kind === 'cta' ? 12 : 13).slice(0, 4);
  const longest = Math.max(...lines.map(l => l.length), 1);
  const size = Math.max(70, Math.min(136, Math.floor(880 / (longest * 0.6))));
  const lineH = Math.round(size * 1.12);
  const blockH = lines.length * lineH;
  const top = Math.round(H * 0.42 - blockH / 2);
  const rise = scene.motion === 'slide' ? 0 : 46;
  const filters: string[] = [];

  // brand mark, top left
  filters.push(`drawbox=x=72:y=88:w=30:h=30:color=${hex(p.accent)}:t=fill`);
  filters.push(drawText(workDir, `brand-${scene.id}`, 'Mapjesmaker', { size: 40, color: hex(p.ink), x: '120', y: '84', extra: 'alpha=0.92' }));
  // label above headline, with a line that draws itself
  if (scene.sub) {
    filters.push(drawText(workDir, `sub-${scene.id}`, scene.sub, { size: 44, color: hex(p.accent), y: String(top - 120), alpha: 'min(1,t/0.3)' }));
    filters.push(`drawbox=x=${Math.round(W * 0.35)}:y=${top - 56}:w=${Math.round(W * 0.3)}:h=8:color=${hex(p.accent)}:t=fill`);
  }
  lines.forEach((line, i) => {
    const delay = 0.12 * i;
    const prog = `min(1,max(0,(t-${delay})/0.45))`;
    const x = scene.motion === 'slide' ? `(w-text_w)/2+${120}*(1-${prog})` : '(w-text_w)/2';
    filters.push(drawText(workDir, `l${i}-${scene.id}`, line, { size, color: hex(p.ink), x, y: `${top + i * lineH}+${rise}*(1-${prog})`, alpha: prog, extra: 'borderw=0' }));
  });
  if (scene.kind === 'cta') {
    filters.push(drawText(workDir, `url-${scene.id}`, 'mapjesmaker.nl', { size: 64, color: hex(p.accent), y: String(top + blockH + 60), alpha: 'min(1,max(0,(t-0.6)/0.4))' }));
  }
  // progress along the whole video
  filters.push(`drawbox=x=0:y=${H - 14}:w=iw:h=14:color=${hex(p.ink)}@0.12:t=fill`);
  const graph = `[0:v]${filters.join(',')}[v0];color=c=${hex(p.accent)}:s=${W}x14:r=${FPS}:d=${d}[bar];[v0][bar]overlay=x='-w+w*(${startAt}+t)/${total}':y=${H - 14}:shortest=1,format=yuv420p[vout]`;

  const tmp = out + '.tmp.mp4';
  await ffmpeg(bin, [
    '-f', 'lavfi', '-i', `gradients=s=${W}x${H}:r=${FPS}:d=${d}:c0=${hex(p.bg1)}:c1=${hex(p.bg2)}:x0=0:y0=0:x1=${W}:y1=${H}:speed=0.012:type=linear`,
    '-filter_complex', graph, '-map', '[vout]', '-t', String(d), '-r', String(FPS),
    '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '18', '-pix_fmt', 'yuv420p', '-an', '-threads', String(mediaLimits.threads), tmp,
  ]);
  renameSync(tmp, out);
}

export interface CaptionCue { start: number; end: number; lines: string[] }

/** One subtitle cue per scene: appears a moment after the scene starts and leaves just before it ends. */
export function captionCues(scenes: { seconds: number; caption: string }[]): CaptionCue[] {
  const cues: CaptionCue[] = [];
  let t = 0;
  for (const s of scenes) {
    if (s.caption.trim()) cues.push({ start: t + 0.35, end: t + s.seconds - 0.15, lines: wrap(s.caption, 28).slice(0, 3) });
    t += s.seconds;
  }
  return cues;
}

const ts = (s: number): string => {
  const ms = Math.round(s * 1000), h = Math.floor(ms / 3_600_000), m = Math.floor(ms / 60_000) % 60, sec = Math.floor(ms / 1000) % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(sec).padStart(2, '0')},${String(ms % 1000).padStart(3, '0')}`;
};

export function toSrt(cues: CaptionCue[]): string {
  return cues.map((c, i) => `${i + 1}\n${ts(c.start)} --> ${ts(c.end)}\n${c.lines.join('\n')}\n`).join('\n');
}

/** Joins the scenes, burns in the subtitles and mixes the sound: the one place where the final video is encoded. */
export async function assemble(bin: string, opts: { sceneFiles: string[]; audio: string; cues: CaptionCue[]; workDir: string; out: string; seconds: number }): Promise<void> {
  const list = join(opts.workDir, 'scenes.txt');
  writeFileSync(list, opts.sceneFiles.map(f => `file '${f.replace(/'/g, "'\\''")}'`).join('\n'));
  const filters: string[] = [];
  opts.cues.forEach((c, ci) => {
    c.lines.forEach((line, li) => {
      const y = 1480 + li * 74;
      filters.push(drawText(opts.workDir, `cap-${ci}-${li}`, line, {
        size: 56, color: 'white', y: String(y), extra: `box=1:boxcolor=0x000000@0.58:boxborderw=18:enable='between(t,${c.start.toFixed(2)},${c.end.toFixed(2)})'`,
      }));
    });
  });
  filters.push('format=yuv420p');
  const tmp = opts.out + '.tmp.mp4';
  await ffmpeg(bin, [
    '-f', 'concat', '-safe', '0', '-i', list, '-i', opts.audio,
    '-vf', filters.join(','), '-af', `loudnorm=I=-16:TP=-1.5:LRA=11,apad,afade=t=out:st=${Math.max(0, opts.seconds - 1.2).toFixed(2)}:d=1.2`,
    '-map', '0:v', '-map', '1:a', '-t', opts.seconds.toFixed(2),
    '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '22', '-pix_fmt', 'yuv420p', '-r', String(FPS),
    '-c:a', 'aac', '-b:a', '160k', '-ar', '44100', '-movflags', '+faststart', '-threads', String(mediaLimits.threads), tmp,
  ], 600_000);
  renameSync(tmp, opts.out);
}

export async function makeThumb(bin: string, video: string, out: string, at = 1.2): Promise<void> {
  await ffmpeg(bin, ['-ss', String(at), '-i', video, '-frames:v', '1', '-vf', 'scale=360:-2', '-q:v', '4', out]);
}
