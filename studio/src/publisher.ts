import { existsSync } from 'node:fs';
import { join } from 'node:path';
import type { Env } from './agents.ts';
import { logEvent, now, type Db } from './db.ts';
import { sha256File } from './media.ts';
import { TikTok } from './tiktok.ts';

interface PubRow { id: number; video_id: number; status: string; mode: 'inbox' | 'direct'; privacy: string; attempts: number }
interface VideoRow { id: number; file: string; sha256: string; status: string; title: string | null; caption: string | null; hashtags: string; production_id: number }

/**
 * The application-level half of the approval gate (the database triggers are the other half).
 * Throws unless the owner approved exactly this file.
 */
export async function assertPublishable(db: Db, dataDir: string, videoId: number): Promise<VideoRow> {
  const v = db.prepare('SELECT id, file, sha256, status, title, caption, hashtags, production_id FROM videos WHERE id = ?').get(videoId) as VideoRow | undefined;
  if (!v) throw new Error('Video bestaat niet');
  if (v.status !== 'approved' && v.status !== 'published') throw new Error('Video is niet goedgekeurd');
  const approval = db.prepare("SELECT 1 FROM approvals WHERE video_id = ? AND decision = 'approve' AND sha256 = ?").get(videoId, v.sha256);
  if (!approval) throw new Error('Geen goedkeuring voor dit bestand');
  const file = join(dataDir, 'videos', v.file);
  if (!existsSync(file) || await sha256File(file) !== v.sha256) throw new Error('Het bestand wijkt af van wat is goedgekeurd');
  return v;
}

const sleep = (ms: number): Promise<void> => new Promise(r => setTimeout(r, ms));

/** Publishes one scheduled item to TikTok. Does nothing (and leaves the item scheduled) until TikTok is connected. */
export async function publishJob(env: Env, publicationId: number, tiktok = new TikTok(env.cfg, env.db), pollMs = 5000): Promise<void> {
  const { db } = env;
  const pub = db.prepare('SELECT id, video_id, status, mode, privacy, attempts FROM publications WHERE id = ?').get(publicationId) as PubRow | undefined;
  if (!pub || pub.status !== 'scheduled') return;
  const video = await assertPublishable(db, env.cfg.dataDir, pub.video_id);
  if (!tiktok.ready()) { db.prepare("UPDATE publications SET error = 'Wacht op TikTok-koppeling' WHERE id = ?").run(pub.id); return; }
  db.prepare("UPDATE publications SET status = 'publishing', attempts = attempts + 1, error = NULL WHERE id = ?").run(pub.id); // the trigger re-checks the approval here
  logEvent(db, `Publicatie van "${video.title}" naar TikTok gestart (${pub.mode === 'inbox' ? 'als concept in je TikTok-inbox' : 'direct'})`, { agent: 'publishing_manager', production: video.production_id });
  try {
    const title = `${video.caption ?? video.title ?? ''} ${(JSON.parse(video.hashtags) as string[]).join(' ')}`.trim();
    const publishId = await tiktok.upload(join(env.cfg.dataDir, 'videos', video.file), { title, privacy: pub.privacy }, pub.mode);
    db.prepare('UPDATE publications SET external_id = ? WHERE id = ?').run(publishId, pub.id);
    for (let i = 0; i < 18; i++) {
      const st = await tiktok.publishStatus(publishId);
      if (st.status === 'PUBLISH_COMPLETE') return finish(db, pub, video, 'published');
      if (st.status === 'SEND_TO_USER_INBOX') return finish(db, pub, video, 'in_inbox');
      if (st.status === 'FAILED') throw new Error(`TikTok weigerde de video: ${st.fail_reason ?? 'onbekende reden'}`);
      await sleep(pollMs);
    }
    logEvent(db, `TikTok verwerkt "${video.title}" nog; de status wordt later opnieuw bekeken`, { agent: 'publishing_manager', level: 'warn' });
  } catch (e) {
    const message = e instanceof Error ? e.message : String(e);
    const giveUp = pub.attempts + 1 >= 3;
    db.prepare('UPDATE publications SET status = ?, error = ? WHERE id = ?').run(giveUp ? 'failed' : 'scheduled', message.slice(0, 300), pub.id);
    logEvent(db, `Publicatie van "${video.title}" mislukt: ${message.slice(0, 160)}`, { agent: 'publishing_manager', level: 'error', production: video.production_id });
    if (giveUp) return;
    throw e;
  }
}

function finish(db: Db, pub: PubRow, video: VideoRow, status: 'published' | 'in_inbox'): void {
  db.prepare('UPDATE publications SET status = ?, published_at = ?, error = NULL WHERE id = ?').run(status, now(), pub.id);
  if (status === 'published') db.prepare("UPDATE videos SET status = 'published' WHERE id = ?").run(video.id);
  logEvent(db, status === 'published' ? `"${video.title}" is gepubliceerd op TikTok` : `"${video.title}" staat als concept in je TikTok-inbox: rond het posten daar af`, { agent: 'publishing_manager', level: 'ok', production: video.production_id });
}
