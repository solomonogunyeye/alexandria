'use strict';

const config = require('./config');
const logger = require('./logger');
const { initDb, closeDb, healthCheck } = require('./db');

config.ensureDirs();

let server = null;

async function start() {
  logger.info('Alexandria starting', {
    service: 'alexandria',
    version: config.app.version,
    env: config.app.env,
    dataDir: config.paths.dataDir,
  });

  initDb();
  const health = healthCheck();
  logger.info('Database health check', health);
  if (!health.ok) {
    logger.error('Database health check failed', health);
    process.exit(1);
  }

  const { createApp, startServer } = require('./api/app');
  const app = await createApp();
  server = await startServer(app);

  console.log(
    `[Alexandria v${config.app.version}] HTTP API listening on ${config.server.host}:${config.server.port}`
  );

  const signals = ['SIGINT', 'SIGTERM'];
  for (const signal of signals) {
    process.on(signal, () => {
      logger.info('Shutdown signal received', { signal });
      stop();
    });
  }
}

async function stop() {
  if (server) {
    server.close(() => {
      logger.info('HTTP server closed');
    });
    server = null;
  }
  closeDb();
  logger.info('Alexandria stopped');
  process.exit(0);
}

start().catch((err) => {
  logger.error('Startup failed', { error: err.message, stack: err.stack });
  process.exit(1);
});

module.exports = { start, stop };
