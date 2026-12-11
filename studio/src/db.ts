import { DatabaseSync } from 'node:sqlite';
import { join } from 'node:path';

export type Db = DatabaseSync;

/** The twelve agents. `position` is the order in which the orchestrator normally involves them. */
export const AGENTS: { key: string; name: string; role: string }[] = [
  { key: 'trend_researcher', name: 'Trend Researcher', role: 'Zoekt onderwerpen en trends die bij Mapjesmaker passen en scoort ze.' },
  { key: 'marketing_strategist', name: 'Marketing Strategist', role: 'Kiest doelgroep, invalshoek, toon en doel van de video.' },
  { key: 'content_planner', name: 'Content Planner', role: 'Zet het idee om in een concreet plan met formaat, lengte en structuur.' },
  { key: 'scriptwriter', name: 'Scriptwriter', role: 'Schrijft het videoscript: haak, kern, bewijs en oproep.' },
  { key: 'creative_director', name: 'Creative Director', role: 'Maakt het storyboard en bepaalt kleur, ritme en beeld per scène.' },
  { key: 'video_producer', name: 'Video Producer', role: 'Rendert de scènes tot beeldmateriaal.' },
  { key: 'audio_specialist', name: 'Audio Specialist', role: 'Kiest of maakt rechtenvrije muziek die bij de stemming past.' },
  { key: 'video_editor', name: 'Video Editor', role: 'Monteert scènes, ondertitels en audio tot de eindvideo.' },
  { key: 'caption_writer', name: 'Caption Writer', role: 'Schrijft bijschrift en hashtags voor de post.' },
  { key: 'quality_controller', name: 'Quality Controller', role: 'Controleert techniek, tekst en regels; stuurt terug bij problemen.' },
  { key: 'publishing_manager', name: 'Publishing Manager', role: 'Legt de video klaar voor jouw goedkeuring en plant na goedkeuring de publicatie.' },
  { key: 'analytics_agent', name: 'Analytics Agent', role: 'Volgt de resultaten van gepubliceerde video\'s en leert daarvan.' },
];

const SCHEMA = `
CREATE TABLE admin (
  id INTEGER PRIMARY KEY CHECK (id = 1),          -- exactly one admin account can exist
  username TEXT NOT NULL,
  password_hash TEXT NOT NULL,
  created_at INTEGER NOT NULL
);

CREATE TABLE sessions (
  token_hash TEXT PRIMARY KEY,
  csrf TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  last_seen INTEGER NOT NULL,
  expires_at INTEGER NOT NULL,
  ip TEXT, ua TEXT
);

CREATE TABLE login_attempts (id INTEGER PRIMARY KEY, ip TEXT NOT NULL, ts INTEGER NOT NULL, ok INTEGER NOT NULL);
CREATE INDEX login_attempts_ip ON login_attempts (ip, ts);

CREATE TABLE agents (
  key TEXT PRIMARY KEY, name TEXT NOT NULL, role TEXT NOT NULL, position INTEGER NOT NULL,
  enabled INTEGER NOT NULL DEFAULT 1,
  status TEXT NOT NULL DEFAULT 'idle',            -- idle | working | error
  current_task_id INTEGER, current_production_id INTEGER, activity TEXT,
  last_active INTEGER, tasks_done INTEGER NOT NULL DEFAULT 0, tasks_failed INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE productions (
  id INTEGER PRIMARY KEY,
  topic TEXT, status TEXT NOT NULL,               -- running | awaiting_approval | done | failed | cancelled
  stage TEXT NOT NULL, context TEXT NOT NULL DEFAULT '{}',
  revision INTEGER NOT NULL DEFAULT 0, feedback TEXT,
  source TEXT NOT NULL DEFAULT 'manual',          -- manual | autopilot
  created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL, error TEXT
);

CREATE TABLE tasks (
  id INTEGER PRIMARY KEY,
  production_id INTEGER REFERENCES productions(id),   -- empty for work that belongs to no production (analytics)
  agent_key TEXT NOT NULL REFERENCES agents(key),
  status TEXT NOT NULL,                           -- queued | running | done | failed
  attempt INTEGER NOT NULL DEFAULT 0, revision INTEGER NOT NULL DEFAULT 0,
  input TEXT, output TEXT, summary TEXT, error TEXT,
  created_at INTEGER NOT NULL, started_at INTEGER, finished_at INTEGER
);
CREATE INDEX tasks_agent ON tasks (agent_key, id);
CREATE INDEX tasks_production ON tasks (production_id, id);

CREATE TABLE jobs (
  id INTEGER PRIMARY KEY, type TEXT NOT NULL, payload TEXT NOT NULL DEFAULT '{}',
  status TEXT NOT NULL DEFAULT 'queued',          -- queued | running | done | failed
  run_at INTEGER NOT NULL, attempts INTEGER NOT NULL DEFAULT 0, max_attempts INTEGER NOT NULL DEFAULT 3,
  locked_by TEXT, locked_until INTEGER, last_error TEXT, created_at INTEGER NOT NULL, unique_key TEXT UNIQUE
);
CREATE INDEX jobs_ready ON jobs (status, run_at);

CREATE TABLE events (
  id INTEGER PRIMARY KEY, ts INTEGER NOT NULL, level TEXT NOT NULL DEFAULT 'info',
  agent_key TEXT, production_id INTEGER, message TEXT NOT NULL, data TEXT
);

CREATE TABLE videos (
  id INTEGER PRIMARY KEY,
  production_id INTEGER NOT NULL REFERENCES productions(id), revision INTEGER NOT NULL DEFAULT 0,
  file TEXT NOT NULL, thumb TEXT, srt TEXT,
  duration REAL, width INTEGER, height INTEGER, size INTEGER, sha256 TEXT NOT NULL,
  title TEXT, caption TEXT, hashtags TEXT NOT NULL DEFAULT '[]',
  script TEXT, storyboard TEXT, audio_info TEXT, qc TEXT, qc_passed INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL,   -- pending_approval | approved | rejected | changes_requested | superseded | published
  created_at INTEGER NOT NULL, decided_at INTEGER, decision_note TEXT
);
CREATE INDEX videos_status ON videos (status, created_at);

-- Append-only record of the owner's decisions.
CREATE TABLE approvals (
  id INTEGER PRIMARY KEY, video_id INTEGER NOT NULL REFERENCES videos(id),
  decision TEXT NOT NULL CHECK (decision IN ('approve','reject','changes')),
  note TEXT, sha256 TEXT NOT NULL, ts INTEGER NOT NULL
);

CREATE TABLE publications (
  id INTEGER PRIMARY KEY, video_id INTEGER NOT NULL REFERENCES videos(id),
  platform TEXT NOT NULL, status TEXT NOT NULL,   -- scheduled | publishing | published | failed | cancelled
  scheduled_at INTEGER NOT NULL, mode TEXT NOT NULL DEFAULT 'inbox', privacy TEXT NOT NULL DEFAULT 'SELF_ONLY',
  external_id TEXT, error TEXT, attempts INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL, published_at INTEGER
);

CREATE TABLE metrics (id INTEGER PRIMARY KEY, publication_id INTEGER NOT NULL REFERENCES publications(id), ts INTEGER NOT NULL, views INTEGER, likes INTEGER, comments INTEGER, shares INTEGER);

CREATE TABLE settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);
CREATE TABLE credentials (platform TEXT PRIMARY KEY, data TEXT NOT NULL, updated_at INTEGER NOT NULL);
CREATE TABLE trends (id INTEGER PRIMARY KEY, topic TEXT NOT NULL, source TEXT NOT NULL, score REAL NOT NULL, used_at INTEGER, created_at INTEGER NOT NULL);

-- Hard gate, part 1: only a video that the owner approved (for exactly this file) can get a publication.
CREATE TRIGGER publications_need_approval_insert BEFORE INSERT ON publications
WHEN NOT EXISTS (
  SELECT 1 FROM videos v JOIN approvals a ON a.video_id = v.id AND a.decision = 'approve' AND a.sha256 = v.sha256
  WHERE v.id = NEW.video_id AND v.status IN ('approved','published'))
BEGIN SELECT RAISE(ABORT, 'publicatie geweigerd: video is niet goedgekeurd'); END;

-- Part 2: the same check when a publication moves to publishing/published.
CREATE TRIGGER publications_need_approval_update BEFORE UPDATE OF status ON publications
WHEN NEW.status IN ('publishing','published') AND NOT EXISTS (
  SELECT 1 FROM videos v JOIN approvals a ON a.video_id = v.id AND a.decision = 'approve' AND a.sha256 = v.sha256
  WHERE v.id = NEW.video_id AND v.status IN ('approved','published'))
BEGIN SELECT RAISE(ABORT, 'publicatie geweigerd: video is niet goedgekeurd'); END;

-- Part 3: a video can only become 'approved' or 'published' after an approval row for its exact file exists.
CREATE TRIGGER videos_need_approval BEFORE UPDATE OF status ON videos
WHEN NEW.status IN ('approved','published') AND NOT EXISTS (
  SELECT 1 FROM approvals a WHERE a.video_id = NEW.id AND a.decision = 'approve' AND a.sha256 = NEW.sha256)
BEGIN SELECT RAISE(ABORT, 'video heeft geen goedkeuring'); END;

CREATE TRIGGER approvals_append_only_update BEFORE UPDATE ON approvals BEGIN SELECT RAISE(ABORT, 'goedkeuringen zijn onveranderlijk'); END;
CREATE TRIGGER approvals_append_only_delete BEFORE DELETE ON approvals BEGIN SELECT RAISE(ABORT, 'goedkeuringen zijn onveranderlijk'); END;
`;

// Migration 2: optional TOTP second factor for the one admin (secret is stored encrypted, see auth.ts).
const TOTP_SCHEMA = `
CREATE TABLE admin_totp (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  secret TEXT NOT NULL,
  last_step INTEGER NOT NULL DEFAULT 0,
  enabled_at INTEGER NOT NULL
);
`;

const MIGRATIONS: string[] = [SCHEMA, TOTP_SCHEMA];
/** The schema version this code understands. A backup from a newer version is refused on restore. */
export const SCHEMA_VERSION = MIGRATIONS.length;

export const now = (): number => Date.now();

export function openDb(file: string): Db {
  const db = new DatabaseSync(file);
  // busy_timeout first: switching a new file to WAL needs a lock, and with the timeout still unset a second process failed straight away.
  db.exec('PRAGMA busy_timeout = 8000;');
  db.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON; PRAGMA synchronous = NORMAL;');
  db.exec('CREATE TABLE IF NOT EXISTS meta (key TEXT PRIMARY KEY, value TEXT NOT NULL)');
  // The server and the worker both open the database at start-up. BEGIN IMMEDIATE makes the second one wait, and the
  // version is read again inside the lock, so a migration is applied exactly once.
  for (;;) {
    db.exec('BEGIN IMMEDIATE');
    try {
      const version = Number((db.prepare("SELECT value FROM meta WHERE key = 'schema_version'").get() as { value: string } | undefined)?.value ?? 0);
      if (version >= MIGRATIONS.length) { db.exec('COMMIT'); break; }
      db.exec(MIGRATIONS[version]);
      db.prepare("INSERT OR REPLACE INTO meta (key, value) VALUES ('schema_version', ?)").run(String(version + 1));
      db.exec('COMMIT');
    } catch (e) { db.exec('ROLLBACK'); throw e; }
  }
  const seed = db.prepare('INSERT OR IGNORE INTO agents (key, name, role, position) VALUES (?, ?, ?, ?)');
  AGENTS.forEach((a, i) => seed.run(a.key, a.name, a.role, i + 1));
  return db;
}

export function openDataDb(dataDir: string): Db { return openDb(join(dataDir, 'studio.db')); }

/** Run `fn` in one write transaction (BEGIN IMMEDIATE avoids deadlocks between server and worker processes). */
export function tx<T>(db: Db, fn: () => T): T {
  db.exec('BEGIN IMMEDIATE');
  try { const r = fn(); db.exec('COMMIT'); return r; } catch (e) { db.exec('ROLLBACK'); throw e; }
}

export function parseJson<T>(s: unknown, fallback: T): T {
  if (typeof s !== 'string' || s === '') return fallback;
  try { return JSON.parse(s) as T; } catch { return fallback; }
}

export function logEvent(db: Db, message: string, opts: { level?: 'info' | 'ok' | 'warn' | 'error'; agent?: string; production?: number; data?: unknown } = {}): void {
  db.prepare('INSERT INTO events (ts, level, agent_key, production_id, message, data) VALUES (?, ?, ?, ?, ?, ?)')
    .run(now(), opts.level ?? 'info', opts.agent ?? null, opts.production ?? null, message, opts.data === undefined ? null : JSON.stringify(opts.data));
}

export function getSetting<T>(db: Db, key: string, fallback: T): T {
  const row = db.prepare('SELECT value FROM settings WHERE key = ?').get(key) as { value: string } | undefined;
  return row ? parseJson<T>(row.value, fallback) : fallback;
}
export function setSetting(db: Db, key: string, value: unknown): void {
  db.prepare('INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value').run(key, JSON.stringify(value));
}
