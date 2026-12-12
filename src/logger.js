'use strict';

const fs = require('node:fs');
const path = require('node:path');
const config = require('./config');

const LEVELS = { error: 0, warn: 1, info: 2, debug: 3 };
const MIN_LEVEL = LEVELS[(process.env.ALEXANDRIA_LOG_LEVEL || 'info').toLowerCase()] ?? LEVELS.info;

let logStream = null;
try {
  const logFile = path.join(config.paths.logsDir, 'alexandria.log');
  logStream = fs.createWriteStream(logFile, { flags: 'a' });
} catch (_err) {
  // Logging must never prevent the application from starting; fall back to stdout.
  logStream = null;
}

function writeStream(level, msg, meta) {
  const entry = {
    service: 'alexandria',
    level,
    timestamp: new Date().toISOString(),
    message: msg,
    ...(meta && Object.keys(meta).length ? { meta } : {}),
  };
  const line = JSON.stringify(entry);
  if (logStream) {
    logStream.write(line + '\n');
  }
  // Mirror errors and warnings to stdout for visibility in the foreground process.
  if (level === 'error' || level === 'warn') {
    process.stderr.write(line + '\n');
  }
}

function sanitize(meta) {
  if (!meta || typeof meta !== 'object') return meta;
  const out = {};
  for (const [key, value] of Object.entries(meta)) {
    const lower = String(key).toLowerCase();
    if (lower.includes('password') || lower.includes('token') || lower.includes('secret') || lower.includes('key')) {
      out[key] = '[REDACTED]';
    } else if (typeof value === 'string' && value.length > 1000) {
      out[key] = value.slice(0, 1000) + '...[TRUNCATED]';
    } else {
      out[key] = value;
    }
  }
  return out;
}

function logger(level, message, meta = {}) {
  if (LEVELS[level] > MIN_LEVEL) return;
  writeStream(level, message, sanitize(meta));
}

module.exports = {
  error: (message, meta) => logger('error', message, meta),
  warn: (message, meta) => logger('warn', message, meta),
  info: (message, meta) => logger('info', message, meta),
  debug: (message, meta) => logger('debug', message, meta),
  stream: logStream,
};
