import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, basename } from 'node:path';
import type { Config } from './config.ts';
import { getSetting, parseJson, now, type Db } from './db.ts';
import { synthTrack, styleFor } from './audio.ts';
import { assemble, captionCues, makeThumb, renderScene, toSrt } from './render.ts';
import { assertDiskSpace, sha256File, probe } from './media.ts';
import { checkText, checkVideo, summarize } from './qc.ts';
import { collectSignals, rankTopics, recentTopics } from './trends.ts';
import { loadInsights, computeInsights, saveInsights } from './insights.ts';
import { chooseFormat, makePlan, readFeedback } from './providers/local.ts';
import { topicById } from './content.ts';
import type { Palette, Provider, ProductionContext, Scene, Storyboard, Tone } from './types.ts';

export interface Env { cfg: Config; db: Db; provider: Provider; fetch?: typeof fetch }
export interface ProductionRow { id: number; topic: string | null; revision: number; feedback: string | null; source: string }
export interface AgentInput {
  env: Env; production: ProductionRow; ctx: ProductionContext; seed: number;
  log(message: string, level?: 'info' | 'ok' | 'warn' | 'error'): void;
}
export interface AgentResult { summary: string; patch: Partial<ProductionContext>; output?: unknown }
export type AgentFn = (i: AgentInput) => Promise<AgentResult>;

/** Order in which the orchestrator involves the agents for one video. */
export const PIPELINE = [
  'trend_researcher', 'marketing_strategist', 'content_planner', 'scriptwriter', 'creative_director',
  'video_producer', 'audio_specialist', 'video_editor', 'caption_writer', 'quality_controller', 'publishing_manager',
] as const;
export type Stage = typeof PIPELINE[number];

const PALETTES: Palette[] = [
  { bg1: '#0f1115', bg2: '#1c3b94', accent: '#ffc233', ink: '#ffffff' },
  { bg1: '#14213d', bg2: '#2f68ec', accent: '#ffc233', ink: '#ffffff' },
  { bg1: '#111316', bg2: '#2a2f37', accent: '#ffc233', ink: '#ffffff' },
  { bg1: '#0b1a3f', bg2: '#5b92ff', accent: '#ffd15e', ink: '#ffffff' },
];

const workDir = (cfg: Config, p: ProductionRow): string => join(cfg.dataDir, 'work', `p${p.id}`, `r${p.revision}`);

function labelFor(format: string, purpose: string, index: number, total: number): string {
  if (format === 'tips') return purpose === 'punt' ? `Tip ${index} van ${total}` : '';
  if (format === 'mythe') return purpose === 'hook' ? 'Mythe' : purpose === 'punt' ? 'De waarheid' : '';
  if (format === 'voor-na') return purpose === 'hook' ? 'Voor' : purpose === 'punt' ? 'Na' : '';
  return purpose === 'hook' ? 'Vraag' : purpose === 'punt' ? 'Antwoord' : '';
}

export const AGENT_FNS: Record<Stage, AgentFn> = {
  async trend_researcher({ env, production, seed, log }) {
    const signals = await collectSignals(env.db, env.fetch);
    log(`${signals.length} signalen verzameld (kennisbank${signals.length ? ' en eigen bronnen' : ''})`);
    const fb = readFeedback(production.feedback ?? undefined);
    const ctxBefore = parseJson<ProductionContext>((env.db.prepare('SELECT context FROM productions WHERE id = ?').get(production.id) as { context: string }).context, {});
    const trend = rankTopics({ seed, insights: loadInsights(env.db), signals, recent: recentTopics(env.db).filter(r => r.at < now() - 1000), avoid: ctxBefore.avoidTopics, wanted: production.topic ?? undefined });
    void fb;
    return { summary: `Onderwerp gekozen: ${trend.topic} (score ${trend.score})`, patch: { trend }, output: { gekozen: trend.topic, redenen: trend.reasons, kandidaten: trend.candidates } };
  },

  async marketing_strategist({ env, ctx, production, seed }) {
    const strategy = await env.provider.strategy({ trend: ctx.trend!, insights: loadInsights(env.db), feedback: production.feedback ?? undefined }, seed);
    return { summary: `Toon: ${strategy.tone}; kernboodschap: ${strategy.keyMessage}`, patch: { strategy }, output: strategy };
  },

  async content_planner({ env, ctx, production, seed }) {
    const insights = loadInsights(env.db);
    const fb = readFeedback(production.feedback ?? undefined);
    const previous = ctx.plan?.format;
    const format = chooseFormat(seed, production.revision > 0 && (fb.otherFormat || (!fb.shorter && !fb.longer && !fb.tone && !fb.otherTopic)) ? previous : undefined, insights.formatWeights);
    const plan = makePlan(format, seed, production.feedback ?? undefined, previous ? ctx.plan?.targetSeconds : undefined);
    return { summary: `Formaat "${plan.format}", ${plan.beats.length} scènes, ${plan.targetSeconds} seconden`, patch: { plan }, output: plan };
  },

  async scriptwriter({ env, ctx, production, seed }) {
    const script = await env.provider.script({ trend: ctx.trend!, strategy: ctx.strategy!, plan: ctx.plan!, feedback: production.feedback ?? undefined }, seed);
    return { summary: `Script van ${script.lines.length} regels, ${script.wordCount} woorden`, patch: { script }, output: script };
  },

  async creative_director({ ctx, seed }) {
    const script = ctx.script!, tone: Tone = ctx.strategy!.tone;
    const palette = PALETTES[seed % PALETTES.length];
    const motions: Record<Tone, Scene['motion'][]> = { energiek: ['slide', 'slide', 'pulse'], rustig: ['zoom', 'zoom', 'pulse'], speels: ['pulse', 'slide', 'zoom'] };
    const puntTotal = script.lines.filter(l => l.purpose === 'punt').length;
    let punt = 0;
    const scenes: Scene[] = script.lines.map((l, i) => {
      if (l.purpose === 'punt') punt++;
      return {
        id: l.id, seconds: l.seconds, headline: l.short, caption: l.text, palette, kind: l.purpose === 'hook' ? 'hook' : l.purpose === 'cta' ? 'cta' : 'content',
        sub: labelFor(script.format, l.purpose, punt, puntTotal), motion: motions[tone][i % 3],
      };
    });
    const storyboard: Storyboard = { scenes, totalSeconds: scenes.reduce((a, s) => a + s.seconds, 0), mood: tone };
    return { summary: `Storyboard met ${scenes.length} scènes, stemming "${tone}"`, patch: { storyboard }, output: storyboard };
  },

  async video_producer({ env, ctx, production, log }) {
    const sb = ctx.storyboard!;
    assertDiskSpace(env.cfg.dataDir, env.cfg.minFreeDiskMb); // a full disk would also break the database
    const dir = workDir(env.cfg, production);
    mkdirSync(dir, { recursive: true });
    const scenes: { id: string; file: string; seconds: number }[] = [];
    let t = 0;
    for (const s of sb.scenes) {
      const file = join(dir, `scene-${s.id}.mp4`);
      await renderScene(env.cfg.ffmpeg, s, file, dir, t, sb.totalSeconds);
      scenes.push({ id: s.id, file, seconds: s.seconds });
      t += s.seconds;
      log(`Scène ${s.id} gerenderd (${scenes.length}/${sb.scenes.length})`);
    }
    return { summary: `${scenes.length} scènes gerenderd (${sb.totalSeconds}s)`, patch: { render: { dir, scenes } }, output: { scenes: scenes.length } };
  },

  async audio_specialist({ env, ctx, production, seed, log }) {
    const sb = ctx.storyboard!;
    const dir = workDir(env.cfg, production);
    mkdirSync(dir, { recursive: true });
    const lib = findLibraryTrack(join(env.cfg.dataDir, 'audio-library'), sb.mood);
    if (lib) {
      log(`Muziek uit eigen bibliotheek gekozen: ${lib.title}`);
      return { summary: `Bibliotheekmuziek "${lib.title}" (${lib.license})`, patch: { audio: { file: lib.file, mood: sb.mood, bpm: lib.bpm ?? 0, key: '', seconds: sb.totalSeconds, license: lib.license, source: lib.source } } };
    }
    const file = join(dir, 'muziek.wav');
    writeFileSync(file, synthTrack(sb.mood, sb.totalSeconds, seed));
    const st = styleFor(sb.mood);
    return {
      summary: `Eigen muziek gemaakt (${sb.mood}, ${st.bpm} bpm, ${st.keyName})`,
      patch: { audio: { file, mood: sb.mood, bpm: st.bpm, key: st.keyName, seconds: sb.totalSeconds, license: 'Zelf gegenereerd door de studio, vrij van auteursrechten', source: 'studio-synthesizer' } },
    };
  },

  async video_editor({ env, ctx, production }) {
    const dir = workDir(env.cfg, production);
    const sb = ctx.storyboard!;
    const cues = captionCues(sb.scenes);
    const srt = join(dir, 'ondertitels.srt');
    writeFileSync(srt, toSrt(cues));
    const out = join(dir, 'eindvideo.mp4');
    await assemble(env.cfg.ffmpeg, { sceneFiles: ctx.render!.scenes.map(s => s.file), audio: ctx.audio!.file, cues, workDir: dir, out, seconds: sb.totalSeconds });
    const thumb = join(dir, 'omslag.jpg');
    await makeThumb(env.cfg.ffmpeg, out, thumb, Math.min(1.5, sb.totalSeconds / 3));
    return { summary: `Video gemonteerd met ${cues.length} ondertitels en muziek (${sb.totalSeconds}s)`, patch: { edit: { file: out, srt, thumb, seconds: sb.totalSeconds } } };
  },

  async caption_writer({ env, ctx, seed }) {
    const post = await env.provider.post({ trend: ctx.trend!, strategy: ctx.strategy!, script: ctx.script! }, seed);
    return { summary: `Bijschrift (${post.caption.length} tekens) en ${post.hashtags.length} hashtags`, patch: { post }, output: post };
  },

  async quality_controller({ env, ctx, production, log }) {
    const text = checkText(ctx.script!, ctx.post!, ctx.plan!.targetSeconds);
    const media = await checkVideo(env.cfg.ffprobe, env.cfg.ffmpeg, ctx.edit!.file, ctx);
    // the same opening line must not go out twice within 30 days
    const first = ctx.script!.lines[0].text;
    const dupes = (env.db.prepare(`SELECT v.script FROM videos v WHERE v.status IN ('approved','published','pending_approval') AND v.production_id != ? AND v.created_at > ?`).all(production.id, now() - 30 * 24 * 3600_000) as { script: string | null }[])
      .filter(r => parseJson<{ lines?: { text: string }[] }>(r.script, {}).lines?.[0]?.text === first).length;
    const dup = { checks: [{ id: 'unique', label: 'Openingszin niet eerder gebruikt', ok: dupes === 0, detail: dupes ? `${dupes}x eerder gebruikt` : 'uniek' }], issues: dupes ? [{ id: 'unique', message: 'Dezelfde openingszin is recent al gebruikt: maak een ander script', fixStage: 'scriptwriter' }] : [] };
    const qc = summarize([text, media, dup]);
    log(qc.passed ? `Kwaliteitscontrole geslaagd (${qc.score}%)` : `Kwaliteitscontrole: ${qc.issues.length} probleem(en)`, qc.passed ? 'ok' : 'warn');
    return { summary: qc.passed ? `Geslaagd, score ${qc.score}%` : `${qc.issues.length} probleem(en): ${qc.issues.map(i => i.id).join(', ')}`, patch: { qc }, output: qc };
  },

  async publishing_manager({ env, ctx, production }) {
    // Puts the finished video in the approval overview. It cannot publish anything: only the owner's approval can.
    const edit = ctx.edit!;
    const base = `${production.id}-r${production.revision}`;
    const dir = join(env.cfg.dataDir, 'videos');
    mkdirSync(dir, { recursive: true });
    copyFileSync(edit.file, join(dir, `${base}.mp4`));
    copyFileSync(edit.thumb, join(dir, `${base}.jpg`));
    copyFileSync(edit.srt, join(dir, `${base}.srt`));
    const p = await probe(env.cfg.ffprobe, join(dir, `${base}.mp4`));
    const sha = await sha256File(join(dir, `${base}.mp4`));
    env.db.prepare("UPDATE videos SET status = 'superseded' WHERE production_id = ? AND status IN ('pending_approval','changes_requested')").run(production.id);
    const id = Number(env.db.prepare(`INSERT INTO videos (production_id, revision, file, thumb, srt, duration, width, height, size, sha256, title, caption, hashtags, script, storyboard, audio_info, qc, qc_passed, status, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending_approval', ?)`).run(
      production.id, production.revision, `${base}.mp4`, `${base}.jpg`, `${base}.srt`, p.duration, p.width, p.height, p.size, sha,
      ctx.post!.title, ctx.post!.caption, JSON.stringify(ctx.post!.hashtags), JSON.stringify(ctx.script), JSON.stringify(ctx.storyboard), JSON.stringify(ctx.audio), JSON.stringify(ctx.qc), ctx.qc?.passed ? 1 : 0, now()).lastInsertRowid);
    return { summary: `Video #${id} staat klaar voor jouw goedkeuring${ctx.qc?.passed ? '' : ' (met waarschuwingen van de kwaliteitscontrole)'}`, patch: {}, output: { videoId: id } };
  },
};

/** Only tracks with a written licence in a sidecar .json are ever used. */
export function findLibraryTrack(dir: string, mood: Tone): { file: string; title: string; license: string; source: string; bpm?: number } | null {
  if (!existsSync(dir)) return null;
  const hits: { file: string; title: string; license: string; source: string; bpm?: number }[] = [];
  for (const f of readdirSync(dir).filter(n => n.endsWith('.json'))) {
    try {
      const meta = JSON.parse(readFileSync(join(dir, f), 'utf8')) as { file?: string; title?: string; license?: string; source?: string; mood?: string; bpm?: number };
      if (!meta.file || !meta.license || meta.license.trim().length < 4 || basename(meta.file) !== meta.file) continue;
      if (meta.mood && meta.mood !== mood) continue;
      const file = join(dir, meta.file);
      if (existsSync(file)) hits.push({ file, title: meta.title ?? meta.file, license: meta.license, source: meta.source ?? 'eigen bibliotheek', bpm: meta.bpm });
    } catch { /* unreadable sidecar: ignore the track */ }
  }
  return hits[0] ?? null;
}

/** Analytics Agent: learns from decisions (and, when a platform is connected, from results). Runs on a schedule, outside any production. */
export async function runAnalytics(env: Env, log: (m: string) => void): Promise<string> {
  const insights = computeInsights(env.db);
  saveInsights(env.db, insights);
  const published = (env.db.prepare("SELECT COUNT(*) AS n FROM publications WHERE status = 'published'").get() as { n: number }).n;
  log(insights.note || 'Nog geen beslissingen om van te leren');
  return `${insights.approved} goedgekeurd, ${insights.rejected} afgewezen, ${insights.changes} aanpassingsverzoeken; ${published} gepubliceerd`;
}

export { topicById, getSetting };
