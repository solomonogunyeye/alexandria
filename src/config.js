'use strict';

const path = require('node:path');

const APP_ROOT = path.resolve(__dirname, '..');

function env(name, def) {
  const v = process.env[name];
  return v === undefined || v === '' ? def : v;
}

function parseIntEnv(name, def) {
  const v = env(name, def);
  const n = Number.parseInt(v, 10);
  return Number.isNaN(n) ? def : n;
}

function parseBoolEnv(name, def) {
  return env(name, String(def)).toLowerCase() === 'true';
}

const config = {
  app: {
    name: 'Alexandria',
    version: require(path.join(APP_ROOT, 'package.json')).version,
    env: env('ALEXANDRIA_ENV', 'development'),
  },
  server: {
    host: env('ALEXANDRIA_HOST', '127.0.0.1'),
    port: parseIntEnv('ALEXANDRIA_PORT', 4010),
    baseUrl: env('ALEXANDRIA_BASE_URL', 'http://127.0.0.1:4010'),
  },
  paths: {
    appRoot: APP_ROOT,
    dataDir: env('ALEXANDRIA_DATA_DIR', path.join(APP_ROOT, 'data')),
    dbPath: env('ALEXANDRIA_DB_PATH', path.join(APP_ROOT, 'data', 'alexandria.db')),
    contentDir: env('ALEXANDRIA_CONTENT_DIR', path.join(APP_ROOT, 'data', 'content')),
    backupDir: env('ALEXANDRIA_BACKUP_DIR', path.join(APP_ROOT, 'data', 'backups')),
    keyDir: env('ALEXANDRIA_KEY_DIR', path.join(APP_ROOT, 'data', 'keys')),
    keyFile: env('ALEXANDRIA_KEY_FILE', path.join(APP_ROOT, 'data', 'keys', 'master.key')),
    logsDir: env('ALEXANDRIA_LOGS_DIR', path.join(APP_ROOT, 'logs')),
    schemaFile: path.join(APP_ROOT, 'database', 'schema.sql'),
    migrationsDir: path.join(APP_ROOT, 'database', 'migrations'),
  },
  security: {
    masterKey: env('ALEXANDRIA_MASTER_KEY', undefined),
    sessionTtlMs: parseIntEnv('ALEXANDRIA_SESSION_TTL_MS', 1000 * 60 * 60 * 8), // 8 hours
    sessionMaxIdleMs: parseIntEnv('ALEXANDRIA_SESSION_MAX_IDLE_MS', 1000 * 60 * 30), // 30 min
    passwordMinLength: parseIntEnv('ALEXANDRIA_PASSWORD_MIN_LENGTH', 12),
    tokenBytes: parseIntEnv('ALEXANDRIA_TOKEN_BYTES', 32),
    scrypt: {
      cost: parseIntEnv('ALEXANDRIA_SCRYPT_N', 1 << 16),
      blockSize: parseIntEnv('ALEXANDRIA_SCRYPT_R', 8),
      parallelization: parseIntEnv('ALEXANDRIA_SCRYPT_P', 1),
      maxmem: parseIntEnv('ALEXANDRIA_SCRYPT_MAXMEM', 128 * 1024 * 1024),
      keylen: parseIntEnv('ALEXANDRIA_SCRYPT_KEYLEN', 64),
    },
    cookieName: env('ALEXANDRIA_COOKIE_NAME', 'alexandria_session'),
    cookieSecure: parseBoolEnv('ALEXANDRIA_COOKIE_SECURE', false),
    cookieSameSite: env('ALEXANDRIA_COOKIE_SAMESITE', 'Lax'),
  },
  search: {
    defaultLimit: parseIntEnv('ALEXANDRIA_SEARCH_DEFAULT_LIMIT', 25),
    maxLimit: parseIntEnv('ALEXANDRIA_SEARCH_MAX_LIMIT', 200),
  },
  cache: {
    enabled: parseBoolEnv('ALEXANDRIA_CACHE_ENABLED', true),
    maxEntries: parseIntEnv('ALEXANDRIA_CACHE_MAX_ENTRIES', 1000),
    ttlMs: parseIntEnv('ALEXANDRIA_CACHE_TTL_MS', 1000 * 60 * 5), // 5 min
  },
  backup: {
    chunkSize: parseIntEnv('ALEXANDRIA_BACKUP_CHUNK_SIZE', 1024 * 1024),
  },
};

module.exports = config;
module.exports.default = config;

// Ensure runtime directories exist at import time so the app fails loudly
// if the data directory cannot be created (fail-closed).
function ensureDirs() {
  const fs = require('node:fs');
  for (const key of ['dataDir', 'contentDir', 'backupDir', 'keyDir', 'logsDir']) {
    const dir = config.paths[key];
    try {
      fs.mkdirSync(dir, { recursive: true });
    } catch (err) {
      throw new Error(`Alexandria cannot create required directory ${dir}: ${err.message}`);
    }
  }
}

module.exports.ensureDirs = ensureDirs;

if (require.main === module) {
  ensureDirs();
  console.log(JSON.stringify({ service: 'alexandria-config', dataDir: config.paths.dataDir }, null, 2));
}
