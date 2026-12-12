'use strict';

const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const config = require('./config');
const logger = require('./logger');

// ---------------------------------------------------------------------------
// Password hashing (scrypt). Passwords are never stored plainly.
// ---------------------------------------------------------------------------
const SCRIPT_DEFAULTS = config.security.scrypt;

function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(
    password,
    salt,
    SCRIPT_DEFAULTS.keylen,
    {
      N: SCRIPT_DEFAULTS.cost,
      r: SCRIPT_DEFAULTS.blockSize,
      p: SCRIPT_DEFAULTS.parallelization,
      maxmem: SCRIPT_DEFAULTS.maxmem,
    }
  );
  return {
    hash: derived.toString('hex'),
    salt,
  };
}

function verifyPassword(password, storedHash, salt) {
  const derived = crypto.scryptSync(
    password,
    salt,
    SCRIPT_DEFAULTS.keylen,
    {
      N: SCRIPT_DEFAULTS.cost,
      r: SCRIPT_DEFAULTS.blockSize,
      p: SCRIPT_DEFAULTS.parallelization,
      maxmem: SCRIPT_DEFAULTS.maxmem,
    }
  );
  return crypto.timingSafeEqual(
    Buffer.from(derived.toString('hex'), 'hex'),
    Buffer.from(storedHash, 'hex')
  );
}

// ---------------------------------------------------------------------------
// Session tokens: random 256-bit tokens, stored as SHA-256 hash + salt.
// Never stored or logged in plaintext.
// ---------------------------------------------------------------------------
function generateSessionToken() {
  return crypto.randomBytes(config.security.tokenBytes).toString('hex');
}

function hashSessionToken(token, salt) {
  return crypto
    .createHash('sha256')
    .update(token)
    .update(salt)
    .digest('hex');
}

function hashSessionTokenWithSalt(token) {
  const salt = crypto.randomBytes(16).toString('hex');
  return { hash: hashSessionToken(token, salt), salt };
}

function constantTimeEqual(a, b) {
  try {
    return crypto.timingSafeEqual(Buffer.from(a, 'hex'), Buffer.from(b, 'hex'));
  } catch (_err) {
    return false;
  }
}

// ---------------------------------------------------------------------------
// Master key management for backup / at-rest encryption.
// Order of precedence: ALEXANDRIA_MASTER_KEY env var > key file > generated key file.
// Keys are never logged.
// ---------------------------------------------------------------------------
let masterKeyBuffer = null;

function loadMasterKey() {
  if (masterKeyBuffer) return masterKeyBuffer;

  const envKey = config.security.masterKey;
  if (envKey) {
    try {
      masterKeyBuffer = Buffer.from(envKey, 'hex');
      if (masterKeyBuffer.length !== 32) {
        throw new Error('ALEXANDRIA_MASTER_KEY must be 32 bytes (64 hex chars)');
      }
      logger.warn('Using master key from ALEXANDRIA_MASTER_KEY environment variable');
      return masterKeyBuffer;
    } catch (err) {
      logger.error('Invalid ALEXANDRIA_MASTER_KEY', { error: err.message });
      throw err;
    }
  }

  const keyFile = config.paths.keyFile;
  let keyBytes;
  if (fs.existsSync(keyFile)) {
    keyBytes = fs.readFileSync(keyFile);
    if (keyBytes.length !== 32) {
      throw new Error(`Master key file ${keyFile} must contain exactly 32 bytes`);
    }
  } else {
    keyBytes = crypto.randomBytes(32);
    fs.mkdirSync(path.dirname(keyFile), { recursive: true, mode: 0o700 });
    fs.writeFileSync(keyFile, keyBytes, { mode: 0o600 });
    logger.info('Generated new master key', { keyFile });
  }
  masterKeyBuffer = keyBytes;
  return keyBytes;
}

function getMasterKey() {
  return loadMasterKey();
}

// ---------------------------------------------------------------------------
// AES-256-GCM encryption for backup files.
// Output format (binary): version byte(0x01) || iv(12) || tag(16) || ciphertext
// ---------------------------------------------------------------------------
const ENCRYPTION_VERSION = 0x01;

function encryptBuffer(plaintext) {
  const key = getMasterKey();
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const ciphertext = Buffer.concat([cipher.update(plaintext), cipher.final()]);
  const tag = cipher.getAuthTag();
  const out = Buffer.allocUnsafe(1 + 12 + 16 + ciphertext.length);
  out[0] = ENCRYPTION_VERSION;
  iv.copy(out, 1);
  tag.copy(out, 13);
  ciphertext.copy(out, 29);
  return out;
}

function decryptBuffer(input) {
  const key = getMasterKey();
  if (input.length < 29 || input[0] !== ENCRYPTION_VERSION) {
    throw new Error('Unsupported or corrupted encrypted backup format');
  }
  const iv = input.subarray(1, 13);
  const tag = input.subarray(13, 29);
  const ciphertext = input.subarray(29);
  const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(ciphertext), decipher.final()]);
}

function sha256Buffer(data) {
  return crypto.createHash('sha256').update(data).digest('hex');
}

function sha256File(filePath) {
  return new Promise((resolve, reject) => {
    const hash = crypto.createHash('sha256');
    const stream = fs.createReadStream(filePath);
    stream.on('data', (chunk) => hash.update(chunk));
    stream.on('end', () => resolve(hash.digest('hex')));
    stream.on('error', reject);
  });
}

module.exports = {
  hashPassword,
  verifyPassword,
  generateSessionToken,
  hashSessionToken,
  hashSessionTokenWithSalt,
  constantTimeEqual,
  getMasterKey,
  encryptBuffer,
  decryptBuffer,
  sha256Buffer,
  sha256File,
  ENCRYPTION_VERSION,
};
