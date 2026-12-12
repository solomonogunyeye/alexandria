#!/usr/bin/env node
'use strict';

require('../src/mcp/server').startMcpServer().catch((err) => {
  console.error('MCP server failed:', err.message);
  process.exit(1);
});