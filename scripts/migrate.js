#!/usr/bin/env node
'use strict';

require('../src/config').ensureDirs();
const { initDb, closeDb, healthCheck } = require('../src/db');
const logger = require('../src/logger');

async function main() {
  const command = process.argv[2];
  switch (command) {
    case 'up': {
      initDb();
      logger.info('Migrations complete');
      break;
    }
    case 'health': {
      initDb();
      const h = healthCheck();
      logger.info('Database health check', h);
      console.log(JSON.stringify(h, null, 2));
      process.exit(h.ok ? 0 : 1);
    }
    default: {
      console.error('Usage: node scripts/migrate.js [up|health]');
      process.exit(2);
    }
  }
  closeDb();
}

main().catch((err) => {
  logger.error('Migration failed', { error: err.message, stack: err.stack });
  process.exit(1);
});
