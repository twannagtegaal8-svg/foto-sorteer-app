import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { openDb, openDataDb, SCHEMA_VERSION } from '../src/db.ts';
import { backupData } from '../src/backup.ts';
import { restoreData } from '../src/restore.ts';
import { cleanupWorkDirs } from '../src/cleanup.ts';
import { statusReport } from '../src/status.ts';

function area(): { data: string; backup: string; cleanup: () => void } {
  const root = mkdtempSync(join(tmpdir(), 'studio-restore-'));
  const data = join(root, 'data'); const backup = join(root, 'backup');
  mkdirSync(join(data, 'videos'), { recursive: true });
  return { data, backup, cleanup: () => rmSync(root, { recursive: true, force: true }) };
}
const setting = (db: ReturnType<typeof openDb>, k: string): string | undefined => (db.prepare('SELECT value FROM settings WHERE key = ?').get(k) as { value: string } | undefined)?.value;

test('back-up neemt secret.key mee (zonder die werkt 2-staps inloggen na een herstel niet) en controleert zichzelf', () => {
  const a = area();
  try {
    const db = openDataDb(a.data);
    writeFileSync(join(a.data, 'secret.key'), 'aa'.repeat(32));
    const r = backupData(db, join(a.data, 'videos'), a.backup, 7, 1_700_000_000_000, { secretFile: join(a.data, 'secret.key') });
    assert.equal(r.verified, true);
    assert.equal(r.secretCopied, true);
    assert.equal(readFileSync(join(a.backup, 'secret.key'), 'utf8'), 'aa'.repeat(32));
    if (process.platform !== 'win32') {
      assert.equal(statSync(join(a.backup, 'secret.key')).mode & 0o077, 0, 'secret.key alleen voor de eigenaar leesbaar');
      assert.equal(statSync(a.backup).mode & 0o077, 0, 'back-upmap alleen voor de eigenaar');
      assert.equal(statSync(r.dbFile).mode & 0o077, 0, 'databasekopie alleen voor de eigenaar');
    }
    db.close();
  } finally { a.cleanup(); }
});

test('herstel zet database, secret.key en ontbrekende video\'s terug; de oude toestand blijft bewaard', () => {
  const a = area();
  try {
    let db = openDataDb(a.data);
    writeFileSync(join(a.data, 'secret.key'), 'aa'.repeat(32));
    writeFileSync(join(a.data, 'videos', 'a.mp4'), 'VIDEO-A');
    db.prepare("INSERT INTO settings (key, value) VALUES ('keuze', 'voor-de-ramp')").run();
    backupData(db, join(a.data, 'videos'), a.backup, 7, 1_700_000_000_000, { secretFile: join(a.data, 'secret.key') });
    // de ramp: er is daarna van alles veranderd en een video is weg
    db.prepare("UPDATE settings SET value = 'na-de-ramp' WHERE key = 'keuze'").run();
    db.close();
    rmSync(join(a.data, 'videos', 'a.mp4'));
    writeFileSync(join(a.data, 'secret.key'), 'bb'.repeat(32));

    const r = restoreData({ backupDir: a.backup, dataDir: a.data, at: 1_700_000_500_000 });
    db = openDataDb(a.data);
    assert.equal(setting(db, 'keuze'), 'voor-de-ramp');
    assert.equal(readFileSync(join(a.data, 'secret.key'), 'utf8'), 'aa'.repeat(32), 'database en secret horen bij elkaar');
    assert.equal(readFileSync(join(a.data, 'videos', 'a.mp4'), 'utf8'), 'VIDEO-A');
    assert.equal(r.videosCopied, 1);
    assert.ok(existsSync(join(r.safetyDir, 'studio.db')), 'de toestand van vlak voor het herstel is bewaard');
    assert.equal(readFileSync(join(r.safetyDir, 'secret.key'), 'utf8'), 'bb'.repeat(32));
    const old = openDb(join(r.safetyDir, 'studio.db'));
    assert.equal(setting(old, 'keuze'), 'na-de-ramp');
    old.close(); db.close();
  } finally { a.cleanup(); }
});

test('herstel kiest standaard de nieuwste databasekopie en kan er een bepaalde kiezen', () => {
  const a = area();
  try {
    const db = openDataDb(a.data);
    db.prepare("INSERT INTO settings (key, value) VALUES ('v', '1')").run();
    const first = backupData(db, join(a.data, 'videos'), a.backup, 7, 1_700_000_000_000);
    db.prepare("UPDATE settings SET value = '2' WHERE key = 'v'").run();
    backupData(db, join(a.data, 'videos'), a.backup, 7, 1_700_000_100_000);
    db.close();
    const r = restoreData({ backupDir: a.backup, dataDir: a.data, dbName: first.dbFile.split(/[\\/]/).pop() });
    const d2 = openDataDb(a.data);
    assert.equal(setting(d2, 'v'), '1');
    d2.close();
    assert.match(r.restoredDb, /studio-\d{8}-\d{6}\.db$/);
    restoreData({ backupDir: a.backup, dataDir: a.data });
    const d3 = openDataDb(a.data);
    assert.equal(setting(d3, 'v'), '2', 'zonder keuze: de nieuwste');
    d3.close();
  } finally { a.cleanup(); }
});

test('herstel weigert terwijl de studio draait, een kapotte kopie en een kopie van een nieuwere versie', () => {
  const a = area();
  try {
    const db = openDataDb(a.data);
    db.prepare("INSERT INTO meta (key, value) VALUES ('worker_heartbeat', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value").run(String(Date.now()));
    backupData(db, join(a.data, 'videos'), a.backup, 7, 1_700_000_000_000);
    assert.throws(() => restoreData({ backupDir: a.backup, dataDir: a.data }), /draait/, 'de worker tikt nog: eerst stoppen');
    assert.doesNotThrow(() => restoreData({ backupDir: a.backup, dataDir: a.data, force: true }));
    db.close();

    // kapotte databasekopie
    const bad = join(a.backup, 'studio-20991231-235959.db');
    writeFileSync(bad, 'dit is geen database');
    const before = readFileSync(join(a.data, 'studio.db'));
    assert.throws(() => restoreData({ backupDir: a.backup, dataDir: a.data, force: true }), /databasekopie|database/i);
    assert.deepEqual(readFileSync(join(a.data, 'studio.db')), before, 'bij een mislukte controle blijft de huidige database onaangeroerd');
    rmSync(bad);

    // nieuwere schemaversie
    const fut = openDb(join(a.backup, 'studio-20991231-235959.db'));
    fut.prepare("UPDATE meta SET value = ? WHERE key = 'schema_version'").run(String(SCHEMA_VERSION + 5));
    fut.close();
    assert.throws(() => restoreData({ backupDir: a.backup, dataDir: a.data, force: true }), /nieuwere/);
  } finally { a.cleanup(); }
});

test('herstel zonder back-up geeft een duidelijke fout', () => {
  const a = area();
  try {
    mkdirSync(a.backup, { recursive: true });
    assert.throws(() => restoreData({ backupDir: a.backup, dataDir: a.data }), /geen databasekopie/i);
  } finally { a.cleanup(); }
});

test('werkmappen van afgeronde producties worden opgeruimd, die van lopende en wachtende niet', () => {
  const a = area();
  try {
    const db = openDataDb(a.data);
    const day = 24 * 3600_000, now = 100 * day;
    const mk = (id: number, status: string, age: number): void => {
      db.prepare('INSERT INTO productions (id, topic, status, stage, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)').run(id, 't', status, 'x', now - age, now - age);
      mkdirSync(join(a.data, 'work', `p${id}`, 'r0'), { recursive: true });
      writeFileSync(join(a.data, 'work', `p${id}`, 'r0', 'x.bin'), 'x'.repeat(1000));
    };
    mk(1, 'done', 30 * day); mk(2, 'done', 2 * day); mk(3, 'awaiting_approval', 90 * day); mk(4, 'running', 90 * day); mk(5, 'cancelled', 20 * day);
    const r = cleanupWorkDirs(db, a.data, 14, now);
    assert.deepEqual(readdirSync(join(a.data, 'work')).sort(), ['p2', 'p3', 'p4']);
    assert.equal(r.removed, 2);
    assert.ok(r.freedBytes >= 2000);
    db.close();
  } finally { a.cleanup(); }
});

test('statusrapport: samenvatting van gezondheid, schijf, wachtrij en laatste back-up', () => {
  const a = area();
  try {
    const db = openDataDb(a.data);
    writeFileSync(join(a.data, 'videos', 'a.mp4'), 'x'.repeat(5000));
    const r0 = statusReport(db, a.data, a.backup);
    assert.equal(r0.admin, false);
    assert.equal(r0.worker.alive, false);
    assert.equal(r0.backup.lastAt, null);
    assert.equal(r0.videos.count, 1);
    assert.ok(r0.disk.freeMb > 0);
    db.prepare("INSERT INTO meta (key, value) VALUES ('worker_heartbeat', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value").run(String(Date.now()));
    const b = backupData(db, join(a.data, 'videos'), a.backup, 7, Date.now());
    utimesSync(b.dbFile, new Date(), new Date());
    const r1 = statusReport(db, a.data, a.backup);
    assert.equal(r1.worker.alive, true);
    assert.ok(r1.backup.lastAt && r1.backup.lastAt > Date.now() - 60_000);
    assert.equal(r1.schemaVersion, SCHEMA_VERSION);
    db.close();
  } finally { a.cleanup(); }
});
