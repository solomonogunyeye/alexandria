'use strict';

const crypto = require('node:crypto');
const path = require('node:path');
const express = require('express');
const config = require('../config');
const logger = require('../logger');
const { initDb, closeDb, healthCheck } = require('../db');
const sessionService = require('../auth/session-service');
const routes = require('./routes');

const PUBLIC_DIR = path.join(config.paths.appRoot, 'public');

function parseCookies(cookieHeader) {
  if (!cookieHeader) return {};
  return cookieHeader.split(';').reduce((acc, cookie) => {
    const [name, ...rest] = cookie.split('=');
    if (name) acc[name.trim()] = rest.join('=').trim();
    return acc;
  }, {});
}

function resolveSessionFromToken(token) {
  const db = require('../db').getDb();
  const sessions = db
    .prepare('SELECT * FROM sessions WHERE is_active = 1 AND revoked_at IS NULL')
    .all();
  const now = new Date();
  for (const session of sessions) {
    if (new Date(session.expires_at) <= now) continue;
    const presentedHash = crypto
      .createHash('sha256')
      .update(token)
      .update(session.session_token_salt)
      .digest('hex');
    try {
      if (
        crypto.timingSafeEqual(
          Buffer.from(presentedHash, 'hex'),
          Buffer.from(session.session_token_hash, 'hex')
        )
      ) {
        return sessionService.validateSessionToken(session.session_id, token);
      }
    } catch (_err) {
      continue;
    }
  }
  return { ok: false, reason: 'session not found' };
}

function authenticationMiddleware(req, res, next) {
  req.correlationId = req.headers['x-correlation-id'] || crypto.randomUUID();
  res.setHeader('X-Correlation-Id', req.correlationId);

  const cookies = parseCookies(req.headers.cookie);
  const token = cookies[config.security.cookieName];

  if (!token) {
    req.session = null;
    req.principal = null;
    req.project = null;
    req.permissions = [];
    return next();
  }

  const resolution = resolveSessionFromToken(token);
  if (!resolution.ok) {
    res.clearCookie(config.security.cookieName, {
      httpOnly: true,
      sameSite: config.security.cookieSameSite,
      secure: config.security.cookieSecure,
      path: '/',
    });
    req.session = null;
    req.principal = null;
    req.project = null;
    req.permissions = [];
    return next();
  }

  req.session = resolution;
  req.principal = {
    principalId: resolution.principalId,
    principalType: resolution.principalType,
  };
  req.project = resolution.project;
  req.permissions = resolution.permissions || [];
  next();
}

async function createApp() {
  await initDb();

  const app = express();
  app.set('trust proxy', false);

  app.use(express.json({ limit: '2mb' }));
  app.use(express.urlencoded({ extended: false }));
  app.use(authenticationMiddleware);

  app.use((req, res, next) => {
    const start = Date.now();
    res.on('finish', () => {
      logger.debug('HTTP request', {
        method: req.method,
        path: req.path,
        status: res.statusCode,
        durationMs: Date.now() - start,
        principalId: req.principal ? req.principal.principalId : null,
        projectId: req.project ? req.project.project_id : null,
        correlationId: req.correlationId,
      });
    });
    next();
  });

  // Serve static files from public directory
  app.use(express.static(PUBLIC_DIR, { index: false }));

  // SPA fallback: serve index.html for non-API routes
  app.get('*', (req, res, next) => {
    if (req.path.startsWith('/api/')) return next();
    res.sendFile(path.join(PUBLIC_DIR, 'index.html'));
  });

  app.get('/api/v1/health', (req, res) => {
    const health = healthCheck();
    res.status(health.ok ? 200 : 503).json({
      service: 'alexandria',
      version: config.app.version,
      status: health.ok ? 'healthy' : 'unhealthy',
      database: health,
    });
  });

  app.use('/api/v1', routes(authenticationMiddleware));

  app.get('/api/v1/openapi.json', (_req, res) => {
    res.type('application/json').send(require('./openapi').spec);
  });

  app.use((req, res) => {
    res.status(404).json({ error: 'not_found', path: req.path });
  });

  app.use((err, req, res, _next) => {
    logger.error('Request error', {
      path: req.path,
      error: err.message,
      correlationId: req.correlationId,
    });
    res.status(err.statusCode || 500).json({
      error: 'internal_error',
      reason: config.app.env === 'development' ? err.message : 'an error occurred',
      correlationId: req.correlationId,
    });
  });

  return app;
}

function startServer(app) {
  return new Promise((resolve, reject) => {
    const server = app.listen(config.server.port, config.server.host, (err) => {
      if (err) return reject(err);
      logger.info('Alexandria HTTP API listening', {
        host: config.server.host,
        port: config.server.port,
      });
      resolve(server);
    });
  });
}

module.exports = {
  createApp,
  startServer,
  closeDb,
  authenticationMiddleware,
};
