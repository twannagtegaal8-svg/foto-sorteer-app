import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, readdirSync, writeFileSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { tempDb } from './helpers.ts';
import { backupData } from '../src/backup.ts';
import { openDb } from '../src/db.ts';

test('back-up maakt een consistente databasekopie en kopieert nieuwe video\'s zonder iets te overschrijven', () => {
  const { db, dir, cleanup } = tempDb();
  try {
    mkdirSync(join(dir, 'videos'));
    writeFileSync(join(dir, 'videos', 'a.mp4'), 'A');
    db.prepare("INSERT INTO settings (key, value) VALUES ('x', '1')").run();
    const dest = join(dir, 'backup');
    const r1 = backupData(db, join(dir, 'videos'), dest, 3, 1_700_000_000_000);
    assert.equal(r1.videosCopied, 1);
    const copy = openDb(r1.dbFile);
    assert.equal((copy.prepare("SELECT value FROM settings WHERE key = 'x'").get() as { value: string }).value, '1');
    copy.close();
    writeFileSync(join(dir, 'videos', 'b.mp4'), 'B');
    writeFileSync(join(dest, 'videos', 'a.mp4'), 'OUD'); // bestaande kopie blijft staan
    const r2 = backupData(db, join(dir, 'videos'), dest, 3, 1_700_000_100_000);
    assert.equal(r2.videosCopied, 1);
    assert.equal(readFileSync(join(dest, 'videos', 'a.mp4'), 'utf8'), 'OUD');
    for (let i = 0; i < 4; i++) backupData(db, join(dir, 'videos'), dest, 3, 1_700_000_200_000 + i * 60_000);
    assert.equal(readdirSync(dest).filter(f => f.endsWith('.db')).length, 3, 'alleen de laatste 3 databasekopieën blijven');
    assert.ok(existsSync(join(dest, 'videos', 'b.mp4')));
  } finally { cleanup(); }
});
