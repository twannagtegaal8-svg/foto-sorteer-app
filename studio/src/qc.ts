import { BLOCKED_WORDS } from './content.ts';
import { averageLuma, meanVolume, probe } from './media.ts';
import type { Post, ProductionContext, QcCheck, QcIssue, QcResult, Script } from './types.ts';

export function blockedWordsIn(text: string): string[] {
  const t = text.toLowerCase();
  return BLOCKED_WORDS.filter(w => t.includes(w));
}

/** Text and rule checks: no media needed, so they are cheap and testable. */
export function checkText(script: Script, post: Post, targetSeconds: number): { checks: QcCheck[]; issues: QcIssue[] } {
  const checks: QcCheck[] = [], issues: QcIssue[] = [];
  const add = (id: string, label: string, ok: boolean, detail: string, fixStage: string, message: string): void => {
    checks.push({ id, label, ok, detail });
    if (!ok) issues.push({ id, message, fixStage });
  };
  const longest = Math.max(...script.lines.map(l => l.text.length));
  add('script-length', 'Scripttekst niet te lang', script.wordCount <= 70 && longest <= 90, `${script.wordCount} woorden, langste regel ${longest} tekens`, 'scriptwriter', 'Het script is te lang: maak het korter');
  add('script-lines', 'Minstens drie scènes', script.lines.length >= 3, `${script.lines.length} scènes`, 'scriptwriter', 'Het script heeft te weinig scènes');
  add('duration-plan', 'Duur klopt met plan', Math.abs(script.totalSeconds - targetSeconds) <= 1, `${script.totalSeconds}s tegen plan ${targetSeconds}s`, 'scriptwriter', 'De scriptduur wijkt af van het plan');
  const scriptText = script.lines.map(l => `${l.short} ${l.text}`).join(' ');
  const badScript = blockedWordsIn(scriptText);
  add('script-claims', 'Geen verboden claims of merknamen in script', badScript.length === 0, badScript.join(', ') || 'schoon', 'scriptwriter', `Het script bevat niet-toegestane woorden: ${badScript.join(', ')}`);
  const postText = `${post.title} ${post.caption} ${post.hashtags.join(' ')}`;
  const badPost = blockedWordsIn(postText);
  add('caption-claims', 'Geen verboden claims of merknamen in bijschrift', badPost.length === 0, badPost.join(', ') || 'schoon', 'caption_writer', `Het bijschrift bevat niet-toegestane woorden: ${badPost.join(', ')}`);
  add('caption-length', 'Bijschrift niet te lang', post.caption.length > 0 && post.caption.length <= 220, `${post.caption.length} tekens`, 'caption_writer', 'Het bijschrift is leeg of te lang');
  const tagsOk = post.hashtags.length >= 3 && post.hashtags.length <= 5 && post.hashtags.every(h => /^#[\p{L}\p{N}_]{2,30}$/u.test(h));
  add('hashtags', '3 tot 5 geldige hashtags', tagsOk, post.hashtags.join(' '), 'caption_writer', 'Gebruik 3 tot 5 geldige hashtags');
  return { checks, issues };
}

/** Looks at the real video file: size, length, sound, picture. */
export async function checkVideo(ffprobeBin: string, ffmpegBin: string, file: string, ctx: ProductionContext): Promise<{ checks: QcCheck[]; issues: QcIssue[] }> {
  const checks: QcCheck[] = [], issues: QcIssue[] = [];
  const add = (id: string, label: string, ok: boolean, detail: string, fixStage: string, message: string): void => {
    checks.push({ id, label, ok, detail });
    if (!ok) issues.push({ id, message, fixStage });
  };
  const p = await probe(ffprobeBin, file);
  add('format', 'Staand formaat 1080x1920', p.width === 1080 && p.height === 1920, `${p.width}x${p.height}`, 'video_editor', 'Het videoformaat is niet 1080x1920');
  const target = ctx.plan?.targetSeconds ?? p.duration;
  add('duration', 'Tussen 8 en 60 seconden en gelijk aan plan', p.duration >= 8 && p.duration <= 60 && Math.abs(p.duration - target) <= 1.5, `${p.duration.toFixed(1)}s`, 'video_editor', 'De videoduur klopt niet');
  add('fps', 'Vloeiende beeldsnelheid', p.fps >= 24 && p.fps <= 61, `${p.fps.toFixed(0)} fps`, 'video_editor', 'De beeldsnelheid klopt niet');
  add('size', 'Bestand kleiner dan 100 MB', p.size > 10_000 && p.size < 100 * 1024 * 1024, `${(p.size / 1048576).toFixed(1)} MB`, 'video_editor', 'Het bestand is leeg of te groot');
  add('audio-present', 'Geluidsspoor aanwezig', p.hasAudio, p.hasAudio ? 'ja' : 'nee', 'audio_specialist', 'De video heeft geen geluid');
  if (p.hasAudio) {
    const vol = await meanVolume(ffmpegBin, file);
    add('audio-level', 'Geluid niet stil en niet te hard', vol !== null && vol > -40 && vol < -8, `${vol === null ? '?' : vol.toFixed(1)} dB gemiddeld`, 'audio_specialist', 'Het geluidsniveau is te laag of te hoog');
  }
  const luma = await averageLuma(ffmpegBin, file);
  add('picture', 'Beeld is niet zwart of leeg', luma > 14, `gemiddelde helderheid ${luma.toFixed(0)}`, 'video_producer', 'Het beeld is vrijwel zwart');
  const a = ctx.audio;
  add('music-rights', 'Muziekrechten vastgelegd', !!a && a.license.length > 3, a ? `${a.license} (${a.source})` : 'geen audiogegevens', 'audio_specialist', 'Voor de muziek is geen licentie vastgelegd');
  return { checks, issues };
}

export function summarize(parts: { checks: QcCheck[]; issues: QcIssue[] }[]): QcResult {
  const checks = parts.flatMap(p => p.checks), issues = parts.flatMap(p => p.issues);
  return { passed: issues.length === 0, score: checks.length ? Math.round((checks.filter(c => c.ok).length / checks.length) * 100) : 0, checks, issues };
}
