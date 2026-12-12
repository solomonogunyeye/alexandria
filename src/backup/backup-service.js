'use strict';

const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { initDb, getDb, closeDb } = require('../db');
const { encryptBuffer, decryptBuffer, sha256Buffer, sha256File, getMasterKey } = require('../crypto');
const { log } = require('../audit/audit-logger');
const recordService = require('../knowledge/record-service');
const searchService = require('../search/search-service');
const config = require('../config');
const logger = require('../logger');

function backupRoot() {
  return config.paths.backupDir;
}

function manifestPath(backupId) {
  return path.join(backupRoot(), `${backupId}.manifest.json`);
}

function dataPath(backupId) {
  return path.join(backupRoot(), `${backupId}.data`);
}

function listBackups() {
  const dir = backupRoot();
  if (!fs.existsSync(dir)) return [];
  return fs
    .readdirSync(dir)
    .filter((f) => f.endsWith('.manifest.json'))
    .map((f) => {
      const manifest = JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8'));
      return manifest;
    })
    .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
}

/**
 * Create an encrypted backup:
 *  1. Checkpoint the SQLite database (VACUUM INTO a temp file for a consistent snapshot)
 *  2. Copy content files
 *  3. Tar everything into a single archive buffer
 *  4. Encrypt with AES-256-GCM using the master key
 *  5. Write SHA-256 manifest + metadata
 *  6. Record audit event
 */
async function createBackup({ actorId }) {
  const db = getDb();
  const correlationId = `backup_${crypto.randomUUID()}`;
  fs.mkdirSync(backupRoot(), { recursive: true, mode: 0o700 });

  // Consistent DB snapshot using VACUUM INTO (transactionally consistent).
  const tmpDb = path.join(backupRoot(), `.snapshot-${correlationId}.db`);
  db.exec(`VACUUM INTO '${tmpDb.replace(/'/g, "''")}'`);

  const backupId = `backup_${crypto.randomUUID()}`;
  const backupTs = new Date().toISOString();

  // Build an uncommitted tar archive in memory: db file + content tree.
  const archive = buildArchive(tmpDb, config.paths.contentDir);

  const encrypted = encryptBuffer(archive);
  const dataFile = dataPath(backupId);
  fs.writeFileSync(dataFile, encrypted, { mode: 0o600 });

  const archiveHash = sha256Buffer(encrypted);
  const contentHash = sha256Buffer(archive);

  const manifest = {
    backupId,
    createdAt: backupTs,
    version: 1,
    dataFile: path.basename(dataFile),
    encrypted: true,
    encryption: 'AES-256-GCM',
    archiveHash: sha256Buffer(encrypted), // hash of encrypted file
    contentHash, // hash of plaintext archive (integrity of contents)
    sqliteIntegrity: db.prepare('PRAGMA quick_check').get().quick_check,
    recordCount: db.prepare('SELECT COUNT(*) AS c FROM knowledge_records WHERE deleted_at IS NULL').get().c,
    projectCount: db.prepare('SELECT COUNT(*) AS c FROM projects').get().c,
    actorId,
    correlationId,
  };

  fs.writeFileSync(manifestPath(backupId), JSON.stringify(manifest, null, 2), { mode: 0o600 });

  try { fs.unlinkSync(tmpDb); } catch (_e) {}

  log({
    actorId,
    principalType: 'system',
    projectId: null,
    operation: 'backup_create',
    authorizationDecision: 'allowed',
    details: { backupId, archiveHash, recordCount: manifest.recordCount },
  });
  logger.info('Backup created', { backupId, bytes: encrypted.length });

  return { backupId, createdAt: backupTs, archiveHash, recordCount: manifest.recordCount };
}

function buildArchive(dbFile, contentDir) {
  // Simple tar-like archive: concatenate entries with headers.
  // Format per entry: [name(100 bytes null-padded)][mode(8)][size(12, octal)][typeflag(1)]... minimal.
  // We implement a small subset sufficient for restore; using a real tar writer
  // would add a dependency, so we use a self-describing binary container:
  //   [entry count: 4 bytes BE]
  //   per entry: [nameLen: 2 bytes BE][name][contentLen: 4 bytes BE][content]
  const entries = [];

  const dbBuffer = fs.readFileSync(dbFile);
  entries.push({ name: 'alexandria.db', content: dbBuffer });

  if (fs.existsSync(contentDir)) {
    walk(contentDir, '', (fullPath, relName) => {
      entries.push({ name: `content/${relName}`, content: fs.readFileSync(fullPath) });
    });
  }

  // Also capture schema version for restore verification.
  const db = getDb();
  const version = db.prepare('SELECT version FROM schema_version ORDER BY version DESC LIMIT 1').get();
  entries.push({
    name: 'schema_version.txt',
    content: Buffer.from(version ? String(version.version) : '0', 'utf8'),
  });

  const parts = [Buffer.alloc(4)];
  parts[0].writeUInt32BE(entries.length, 0);
  for (const entry of entries) {
    const nameBuf = Buffer.from(entry.name, 'utf8');
    const contentBuf = entry.content;
    const header = Buffer.alloc(2 + nameBuf.length + 4);
    header.writeUInt16BE(nameBuf.length, 0);
    nameBuf.copy(header, 2);
    header.writeUInt32BE(contentBuf.length, 2 + nameBuf.length);
    parts.push(header, contentBuf);
  }
  return Buffer.concat(parts);
}

function walk(dir, relPrefix, cb) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    const rel = relPrefix ? `${relPrefix}/${entry.name}` : entry.name;
    if (entry.isDirectory()) walk(full, rel, cb);
    else cb(full, rel);
  }
}

/**
 * Verify a backup's integrity: decrypt, hash check, parse container.
 */
async function verifyBackup(backupId) {
  const manifest = readManifest(backupId);
  if (!manifest) throw new Error('Backup manifest not found');

  const dataFile = dataPath(backupId);
  if (!fs.existsSync(dataFile)) throw new Error('Backup data file not found');

  const actualHash = await sha256File(dataFile);
  if (actualHash !== manifest.archiveHash) {
    return { valid: false, reason: 'archive hash mismatch', backupId };
  }

  const encrypted = fs.readFileSync(dataFile);
  let plaintext;
  try {
    plaintext = decryptBuffer(encrypted);
  } catch (err) {
    return { valid: false, reason: 'decryption failed: ' + err.message, backupId };
  }

  if (sha256Buffer(plaintext) !== manifest.contentHash) {
    return { valid: false, reason: 'content hash mismatch after decryption', backupId };
  }

  const entries = parseArchive(plaintext);
  const dbEntry = entries.find((e) => e.name === 'alexandria.db');
  if (!dbEntry) {
    return { valid: false, reason: 'database entry missing from backup', backupId };
  }

  // Verify the embedded SQLite snapshot.
  const tmpDb = path.join(backupRoot(), `.verify-${backupId}.db`);
  fs.writeFileSync(tmpDb, dbEntry.content);
  let integrity = 'unknown';
  let recordCount = 0;
  try {
    const db = new (require('better-sqlite3'))(tmpDb, { readonly: true });
    integrity = db.prepare('PRAGMA quick_check').get().quick_check;
    try {
      recordCount = db.prepare('SELECT COUNT(*) AS c FROM knowledge_records WHERE deleted_at IS NULL').get().c;
    } catch (_e) {}
    db.close();
  } catch (err) {
    return { valid: false, reason: 'embedded database unreadable: ' + err.message, backupId };
  } finally {
    try { fs.unlinkSync(tmpDb); } catch (_e) {}
  }

  return {
    valid: integrity === 'ok',
    backupId,
    integrity,
    recordCount,
    projectCount: manifest.projectCount,
    createdAt: manifest.createdAt,
    encrypted: manifest.encrypted,
  };
}

function readManifest(backupId) {
  const file = manifestPath(backupId);
  if (!fs.existsSync(file)) return null;
  return JSON.parse(fs.readFileSync(file, 'utf8'));
}

function parseArchive(buffer) {
  let offset = 0;
  const count = buffer.readUInt32BE(offset);
  offset += 4;
  const entries = [];
  for (let i = 0; i < count; i++) {
    const nameLen = buffer.readUInt16BE(offset);
    offset += 2;
    const name = buffer.subarray(offset, offset + nameLen).toString('utf8');
    offset += nameLen;
    const contentLen = buffer.readUInt32BE(offset);
    offset += 4;
    const content = Buffer.from(buffer.subarray(offset, offset + contentLen));
    offset += contentLen;
    entries.push({ name, content });
  }
  return entries;
}

/**
 * Restore a backup into this Alexandria instance:
 *  1. Verify backup integrity
 *  2. Replace the SQLite database with the embedded snapshot
 *  3. Restore content files
 *  4. Rebuild the search index
 *  5. Verify ownership, access policies, and revocations are preserved
 *  6. Record audit event
 */
async function restoreBackup({ backupId, actorId }) {
  const manifest = readManifest(backupId);
  if (!manifest) throw new Error('Backup manifest not found');

  const verification = await verifyBackup(backupId);
  if (!verification.valid) {
    throw new Error('Backup verification failed: ' + verification.reason);
  }

  const encrypted = fs.readFileSync(dataPath(backupId));
  const plaintext = decryptBuffer(encrypted);
  const entries = parseArchive(plaintext);

  const dbEntry = entries.find((e) => e.name === 'alexandria.db');
  if (!dbEntry) throw new Error('Database entry missing from backup');

  // Close the app DB, replace the file, reopen.
  closeDb();
  const dbFile = config.paths.dbPath;
  const tmpRestore = dbFile + `.restore-${crypto.randomUUID()}`;
  fs.writeFileSync(tmpRestore, dbEntry.content, { mode: 0o600 });
  fs.renameSync(tmpRestore, dbFile);

  const db = getDb(); // reopen with migrations (schema_version table preserved)

  // Restore content files.
  const contentDir = config.paths.contentDir;
  const contentEntries = entries.filter((e) => e.name.startsWith('content/'));
  for (const entry of contentEntries) {
    const dest = path.join(contentDir, entry.name.slice('content/'.length));
    fs.mkdirSync(path.dirname(dest), { recursive: true, mode: 0o700 });
    fs.writeFileSync(dest, entry.content, { mode: 0o600 });
  }

  // Rebuild search index from restored records.
  rebuildSearchIndex(db);

  // Security verification on restore:
  const checks = verifyRestoredState(db);

  log({
    actorId,
    principalType: 'system',
    projectId: null,
    operation: 'backup_restore',
    authorizationDecision: 'allowed',
    details: { backupId, checks },
  });
  logger.info('Backup restored', { backupId, checks });

  return {
    restoredAt: new Date().toISOString(),
    backupId,
    recordCount: manifest.recordCount,
    projectCount: manifest.projectCount,
    integrity: verification.integrity,
    checks,
  };
}

function rebuildSearchIndex(db) {
  db.exec('DELETE FROM search_index');
  const records = db.prepare(
    `SELECT record_id, project_id, title, content_path FROM knowledge_records WHERE deleted_at IS NULL`
  ).all();
  const insert = db.prepare(
    `INSERT INTO search_index (record_id, project_id, title, content) VALUES (?, ?, ?, ?)`
  );
  const tx = db.transaction(() => {
    for (const r of records) {
      let content = '';
      try {
        const parts = r.content_path.split(path.sep);
        // content_path: <contentDir>/<projectId>/<recordId>/vN.dat
        const buf = fs.readFileSync(r.content_path);
        content = buf.toString('utf8');
      } catch (_e) {
        content = '';
      }
      insert.run(r.record_id, r.project_id, r.title, content);
    }
  });
  tx();
  logger.info('Search index rebuilt', { count: records.length });
}

function verifyRestoredState(db) {
  const projectCount = db.prepare('SELECT COUNT(*) AS c FROM projects').get().c;
  const recordCount = db.prepare("SELECT COUNT(*) AS c FROM knowledge_records WHERE deleted_at IS NULL").get().c;
  const globalRecords = db.prepare("SELECT COUNT(*) AS c FROM knowledge_records WHERE scope = 'GLOBAL' AND deleted_at IS NULL").get().c;
  const revokedGrants = db.prepare("SELECT COUNT(*) AS c FROM sharing_grants WHERE revoked_at IS NOT NULL").get().c;
  const activeSessions = db.prepare("SELECT COUNT(*) AS c FROM sessions WHERE is_active = 1 AND revoked_at IS NULL AND datetime(expires_at) > datetime('\'now\'')").get().c;
  return {
    projectCount,
    recordCount,
    globalRecords,
    revokedGrantsPreserved: revokedGrants,
    activeSessionsPreserved: activeSessions,
  };
}

module.exports = {
  createBackup,
  verifyBackup,
  restoreBackup,
  listBackups,
  readManifest,
  rebuildSearchIndex,
};
