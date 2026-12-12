'use strict';

const Database = require('better-sqlite3');
const path = require('node:path');
const fs = require('node:fs');
const config = require('./config');
const logger = require('./logger');

let db = null;

function openDb() {
  const database = new Database(config.paths.dbPath);
  database.pragma('journal_mode = WAL');
  database.pragma('foreign_keys = ON');
  database.pragma('busy_timeout = 5000');
  database.pragma('synchronous = NORMAL');
  database.pragma('temp_store = MEMORY');
  return database;
}

function applyMigrations(database) {
  database.exec(
    `CREATE TABLE IF NOT EXISTS schema_version (
       version INTEGER PRIMARY KEY,
       applied_at TEXT NOT NULL DEFAULT (datetime('now'))
     )`
  );

  const migrationsDir = config.paths.migrationsDir;
  if (!fs.existsSync(migrationsDir)) {
    logger.warn('Migrations directory not found', { dir: migrationsDir });
    return;
  }

  const files = fs
    .readdirSync(migrationsDir)
    .filter((f) => f.endsWith('.sql'))
    .sort();

  const applied = new Set(
    database
      .prepare('SELECT version FROM schema_version')
      .all()
      .map((row) => row.version)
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
    logger.info('Migration applied', { migration: file, version });
  }
}

function initDb() {
  if (db) return db;
  db = openDb();
  applyMigrations(db);
  logger.info('Database initialized', { path: config.paths.dbPath });
  return db;
}

function getDb() {
  if (!db) {
    throw new Error('Database not initialized. Call initDb() first.');
  }
  return db;
}

function closeDb() {
  if (db) {
    try { db.close(); } catch (_err) {}
    db = null;
    logger.info('Database closed');
  }
}

function healthCheck() {
  const database = getDb();
  const result = database.prepare('SELECT 1 AS ok').get();
  const version = database.prepare('SELECT sqlite_version() AS v').get();
  const integrity = database.prepare('PRAGMA quick_check').get();
  return {
    ok: result.ok === 1 && integrity.quick_check === 'ok',
    sqlite: version.v,
    integrity: integrity.quick_check,
    path: config.paths.dbPath,
  };
}

function setDbForTesting(newDb) {
  db = newDb;
}

module.exports = { initDb, getDb, closeDb, healthCheck, setDbForTesting };
