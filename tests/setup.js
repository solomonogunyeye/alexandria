import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const testDir = mkdtempSync(join(tmpdir(), 'alexandria-test-'));
process.env.ALEXANDRIA_DB_PATH = join(testDir, 'alexandria.db');
process.env.ALEXANDRIA_CONTENT_DIR = join(testDir, 'content');
process.env.ALEXANDRIA_BACKUP_DIR = join(testDir, 'backups');
process.env.ALEXANDRIA_KEY_DIR = join(testDir, 'keys');
process.env.ALEXANDRIA_MASTER_KEY = '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef';
process.env.ALEXANDRIA_ENV = 'test';

// Use CJS require for db module to avoid ESM/CJS module instance isolation issues.
const dbModule = require('../src/db.js');

// Re-export for test files.
export const initDb = dbModule.initDb;
export const getDb = dbModule.getDb;
export const closeDb = dbModule.closeDb;
export const setDbForTesting = dbModule.setDbForTesting;

// Create a fresh database connection and inject it into src/db.js.
export function resetDatabase() {
  closeDb();
  const fs = require('node:fs');
  const path = require('node:path');
  const Database = require('better-sqlite3');
  const config = require('../src/config.js');
  const dbPath = process.env.ALEXANDRIA_DB_PATH;
  try { fs.rmSync(dbPath, { force: true }); } catch (_) {}
  try { fs.rmSync(dbPath + '-wal', { force: true }); } catch (_) {}
  try { fs.rmSync(dbPath + '-shm', { force: true }); } catch (_) {}

  const database = new Database(dbPath);
  database.pragma('journal_mode = WAL');
  database.pragma('foreign_keys = ON');
  database.pragma('busy_timeout = 5000');
  database.pragma('synchronous = NORMAL');
  database.pragma('temp_store = MEMORY');

  // Run migrations
  database.exec(
    `CREATE TABLE IF NOT EXISTS schema_version (
       version INTEGER PRIMARY KEY,
       applied_at TEXT NOT NULL DEFAULT (datetime('now'))
     )`);
  const migrationsDir = config.paths.migrationsDir;
  const files = fs.readdirSync(migrationsDir).filter((f) => f.endsWith('.sql')).sort();
  const applied = new Set(
    database.prepare('SELECT version FROM schema_version').all().map((r) => r.version),
  );
  for (const file of files) {
    const version = Number.parseInt(file.split('_')[0], 10);
    if (!Number.isFinite(version)) continue;
    if (applied.has(version)) continue;
    const sql = fs.readFileSync(path.join(migrationsDir, file), 'utf8');
    const tx = database.transaction(() => {
      database.exec(sql);
      database.prepare('INSERT INTO schema_version (version) VALUES (?)').run(version);
    });
    tx();
  }

  setDbForTesting(database);
  return database;
}
