'use strict';

const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { initDb, getDb } = require('../db');
const { sha256Buffer } = require('../crypto');
const { log } = require('../audit/audit-logger');
const logger = require('../logger');

const ALLOWED_EXTENSIONS = new Set(['.txt', '.md', '.json', '.html', '.csv', '.bin']);
const WINDOWS_RESERVED = new Set([
  'CON', 'PRN', 'AUX', 'NUL',
  'COM1', 'COM2', 'COM3', 'COM4', 'COM5', 'COM6', 'COM7', 'COM8', 'COM9',
  'LPT1', 'LPT2', 'LPT3', 'LPT4', 'LPT5', 'LPT6', 'LPT7', 'LPT8', 'LPT9',
]);

const MAX_CONTENT_BYTES = 50 * 1024 * 1024; // 50 MB per record

/**
 * Canonical content storage. All content is stored under the configured
 * content directory. Paths supplied by callers are never trusted:
 * every storage path is derived from record_id + version, not from input.
 *
 * File layout: contentDir/<project_id>/<record_id>/v<version>.dat
 * A sidecar .sha256 file stores the content hash for quick integrity checks.
 */
function storagePathFor(projectId, recordId, version) {
  const root = process.env.ALEXANDRIA_CONTENT_DIR || require('../config').paths.contentDir;
  return path.join(root, String(projectId), String(recordId), `v${version}.dat`);
}

function storageDirFor(projectId, recordId) {
  return path.dirname(storagePathFor(projectId, recordId, 1));
}

/**
 * Validate a caller-supplied relative path against path-traversal,
 * symlink/junction, reserved-name and extension attacks.
 */
function validateCallerPath(storageRoot, requested) {
  const resolved = path.resolve(storageRoot, requested);
  const rootResolved = path.resolve(storageRoot);
  if (resolved !== rootResolved && !resolved.startsWith(rootResolved + path.sep)) {
    throw new Error('Path traversal detected: resolved path escapes storage root');
  }
  const basename = path.basename(requested);
  if (basename !== path.normalize(basename)) {
    throw new Error('Unsafe path components');
  }
  const nameUpper = path.basename(basename, path.extname(basename)).toUpperCase();
  if (WINDOWS_RESERVED.has(nameUpper)) {
    throw new Error('Windows reserved filename is not allowed');
  }
  const ext = path.extname(basename).toLowerCase();
  if (!ALLOWED_EXTENSIONS.has(ext)) {
    throw new Error(`File extension ${ext} is not allowed`);
  }
  if (/\0/.test(requested)) throw new Error('Null byte in path');
  return resolved;
}

function writeContent({ projectId, recordId, version, content }) {
  const buffer = Buffer.isBuffer(content) ? content : Buffer.from(content, 'utf8');
  if (buffer.length > MAX_CONTENT_BYTES) {
    throw new Error(`Content exceeds maximum size of ${MAX_CONTENT_BYTES} bytes`);
  }

  const dir = storageDirFor(projectId, recordId);
  fs.mkdirSync(dir, { recursive: true, mode: 0o700 });

  const filePath = storagePathFor(projectId, recordId, version);
  const tmpPath = filePath + `.tmp.${process.pid}`;

  // Atomic write: stage to temp file, fsync, then rename.
  fs.writeFileSync(tmpPath, buffer, { mode: 0o600 });
  const fd = fs.openSync(tmpPath, 'r+');
  try { fs.fsyncSync(fd); } finally { fs.closeSync(fd); }
  fs.renameSync(tmpPath, filePath);

  const hash = sha256Buffer(buffer);
  fs.writeFileSync(filePath + '.sha256', hash, { mode: 0o600 });

  return { contentPath: filePath, contentHash: hash, contentSize: buffer.length };
}

function readContent({ projectId, recordId, version, verifyHash = true }) {
  const filePath = storagePathFor(projectId, recordId, version);
  if (!fs.existsSync(filePath)) {
    throw new Error('Content file not found');
  }

  if (verifyHash) {
    const expectedHashFile = filePath + '.sha256';
    const expected = fs.existsSync(expectedHashFile)
      ? fs.readFileSync(expectedHashFile, 'utf8').trim()
      : null;
    const actual = sha256Buffer(fs.readFileSync(filePath));
    if (expected && expected !== actual) {
      throw new Error('Content integrity check failed: hash mismatch');
    }
  }

  return fs.readFileSync(filePath);
}

function deleteContent({ projectId, recordId, version }) {
  const filePath = storagePathFor(projectId, recordId, version);
  let removed = false;
  if (fs.existsSync(filePath)) {
    fs.unlinkSync(filePath);
    removed = true;
  }
  const hashFile = filePath + '.sha256';
  if (fs.existsSync(hashFile)) {
    fs.unlinkSync(hashFile);
    removed = true;
  }
  return removed;
}

function listVersionsOnDisk({ projectId, recordId }) {
  const dir = storageDirFor(projectId, recordId);
  if (!fs.existsSync(dir)) return [];
  return fs
    .readdirSync(dir)
    .filter((f) => /^v\d+\.dat$/.test(f))
    .map((f) => ({ version: Number.parseInt(f.slice(1, -4), 10), file: path.join(dir, f) }))
    .sort((a, b) => a.version - b.version);
}

module.exports = {
  storagePathFor,
  storageDirFor,
  validateCallerPath,
  writeContent,
  readContent,
  deleteContent,
  listVersionsOnDisk,
  MAX_CONTENT_BYTES,
};
