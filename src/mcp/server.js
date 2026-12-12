'use strict';

const { Server } = require('@modelcontextprotocol/sdk/server/index.js');
const { StdioServerTransport } = require('@modelcontextprotocol/sdk/server/stdio.js');
const { CallToolRequestSchema, ListToolsRequestSchema, ErrorCode, McpError } = require('@modelcontextprotocol/sdk/types.js');
const config = require('../config');
const { initDb, getDb, closeDb, healthCheck } = require('../db');
const sessionService = require('../auth/session-service');
const authorization = require('../auth/authorization');
const projectService = require('../project/project-service');
const recordService = require('../knowledge/record-service');
const filing = require('../knowledge/filing');
const searchService = require('../search/search-service');
const backupService = require('../backup/backup-service');
const principalService = require('../auth/principal-service');
const logger = require('../logger');

let server = null;
let isInitialized = false;

function initializeServices() {
  if (isInitialized) return;
  config.ensureDirs();
  initDb();
  const health = healthCheck();
  if (!health.ok) {
    throw new Error('Database health check failed: ' + JSON.stringify(health));
  }
  isInitialized = true;
  logger.info('MCP server services initialized');
}

function getAuthenticatedContext(sessionToken) {
  const resolution = sessionService.validateSessionToken('mcp-' + sessionToken, sessionToken);
  if (!resolution.ok) {
    throw new McpError(ErrorCode.InvalidRequest, 'Invalid or expired session token');
  }
  return {
    principalId: resolution.principalId,
    principalType: resolution.principalType,
    projectId: resolution.projectId,
    permissions: resolution.permissions,
  };
}

const TOOLS = [
  {
    name: 'identify_principal',
    description: 'Identify the authenticated principal and their active project context',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
  },
  {
    name: 'identify_active_project',
    description: 'Get details of the active project for the current session',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
  },
  {
    name: 'search_knowledge',
    description: 'Search authorized knowledge within the active project scope',
    inputSchema: {
      type: 'object',
      properties: {
        query: { type: 'string', description: 'Search query' },
        type: { type: 'string', enum: ['fulltext', 'exact', 'metadata'], default: 'fulltext' },
        limit: { type: 'number', minimum: 1, maximum: 200, default: 25 },
        offset: { type: 'number', minimum: 0, default: 0 },
        filters: { type: 'object', description: 'Metadata filters (record_type, category, classification, scope, etc.)' },
      },
      required: ['query'],
    },
  },
  {
    name: 'retrieve_record',
    description: 'Retrieve a specific record by ID with content',
    inputSchema: {
      type: 'object',
      properties: {
        recordId: { type: 'string', description: 'Record ID to retrieve' },
      },
      required: ['recordId'],
    },
  },
  {
    name: 'file_knowledge',
    description: 'File new knowledge with full metadata and provenance',
    inputSchema: {
      type: 'object',
      properties: {
        title: { type: 'string', minLength: 1 },
        recordType: { type: 'string', minLength: 1 },
        category: { type: 'string', minLength: 1 },
        content: { type: 'string', minLength: 1 },
        classification: { type: 'string', enum: ['PUBLIC', 'INTERNAL', 'CONFIDENTIAL', 'RESTRICTED'], default: 'INTERNAL' },
        importance: { type: 'string', enum: ['CRITICAL', 'HIGH', 'NORMAL', 'LOW', 'TEMPORARY'], default: 'NORMAL' },
        scope: { type: 'string', enum: ['GLOBAL', 'USER', 'PROJECT', 'SHARED', 'QUARANTINED'], default: 'PROJECT' },
        source: { type: 'object', description: 'Source metadata (sourceType, sourceReference, originatingModel, originatingAgent, confidence)' },
        labels: { type: 'array', items: { type: 'string' } },
        tags: { type: 'array', items: { type: 'string' } },
        retentionPolicy: { type: 'string' },
        expiresAt: { type: 'string', format: 'date-time' },
        accessPolicy: { type: 'object' },
        idempotencyKey: { type: 'string' },
        allowGlobal: { type: 'boolean', default: false },
      },
      required: ['title', 'recordType', 'category', 'content'],
    },
  },
  {
    name: 'update_record',
    description: 'Update an existing record (creates new version)',
    inputSchema: {
      type: 'object',
      properties: {
        recordId: { type: 'string', minLength: 1 },
        content: { type: 'string' },
        title: { type: 'string' },
        classification: { type: 'string', enum: ['PUBLIC', 'INTERNAL', 'CONFIDENTIAL', 'RESTRICTED'] },
        lifecycleStatus: { type: 'string', enum: ['INGESTED', 'CLASSIFICATION_PENDING', 'CLASSIFIED', 'UNDER_REVIEW', 'APPROVED', 'ACTIVE', 'SUPERSEDED', 'REVOKED', 'ARCHIVED', 'QUARANTINED'] },
        approvalStatus: { type: 'string', enum: ['pending', 'approved', 'rejected', 'revoked'] },
        changeSummary: { type: 'string' },
      },
      required: ['recordId'],
    },
  },
  {
    name: 'get_record_history',
    description: 'Get version history for a record',
    inputSchema: {
      type: 'object',
      properties: {
        recordId: { type: 'string', minLength: 1 },
      },
      required: ['recordId'],
    },
  },
  {
    name: 'create_handover',
    description: 'Create a session handover record for work continuity',
    inputSchema: {
      type: 'object',
      properties: {
        projectId: { type: 'string', minLength: 1 },
        task: { type: 'string', description: 'Current task description' },
        workCompleted: { type: 'string', description: 'Summary of work completed' },
        decisionsMade: { type: 'string', description: 'Key decisions made' },
        relevantFiles: { type: 'array', items: { type: 'string' }, description: 'Relevant file paths or record IDs' },
        outstandingWork: { type: 'string', description: 'Outstanding work items' },
        knownIssues: { type: 'string', description: 'Known issues or blockers' },
        nextActions: { type: 'string', description: 'Recommended next actions' },
        knowledgeReferences: { type: 'array', items: { type: 'string' }, description: 'Related record IDs' },
      },
      required: ['projectId', 'task', 'workCompleted', 'outstandingWork', 'nextActions'],
    },
  },
  {
    name: 'get_latest_handover',
    description: 'Retrieve the latest handover for a project',
    inputSchema: {
      type: 'object',
      properties: {
        projectId: { type: 'string', minLength: 1 },
      },
      required: ['projectId'],
    },
  },
  {
    name: 'list_projects',
    description: 'List projects accessible to the current principal',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
  },
  {
    name: 'get_project_context',
    description: 'Get full project context assembly (identity, instructions, state, decisions, constraints, handovers, global knowledge)',
    inputSchema: {
      type: 'object',
      properties: {
        projectId: { type: 'string', minLength: 1 },
      },
      required: ['projectId'],
    },
  },
];

async function handleToolCall(name, args, context) {
  const { principalId, principalType, projectId: sessionProjectId, permissions } = context;

  switch (name) {
    case 'identify_principal': {
      return {
        content: [{ type: 'text', text: JSON.stringify({ principalId, principalType, projectId: sessionProjectId, permissions }, null, 2) }],
      };
    }

    case 'identify_active_project': {
      if (!sessionProjectId) {
        throw new McpError(ErrorCode.InvalidRequest, 'No active project context in session');
      }
      const project = projectService.getProject(sessionProjectId);
      if (!project) {
        throw new McpError(ErrorCode.InvalidRequest, 'Active project not found');
      }
      return {
        content: [{ type: 'text', text: JSON.stringify(project, null, 2) }],
      };
    }

    case 'search_knowledge': {
      if (!sessionProjectId) {
        throw new McpError(ErrorCode.InvalidRequest, 'No active project context; search requires project scope');
      }
      if (!permissions.includes('record:read')) {
        throw new McpError(ErrorCode.InvalidRequest, 'Missing record:read permission');
      }
      const { query, type = 'fulltext', limit = 25, offset = 0, filters = {} } = args;
      let result;
      if (type === 'exact') {
        result = searchService.exactSearch(sessionProjectId, { query, field: filters.field || 'title', limit, offset, actorId: principalId, principalType });
      } else if (type === 'metadata') {
        result = searchService.metadataSearch(sessionProjectId, { filters, limit, offset, actorId: principalId, principalType });
      } else {
        result = searchService.fullTextSearch(sessionProjectId, { query, limit, offset, actorId: principalId, principalType });
      }
      return { content: [{ type: 'text', text: JSON.stringify({ projectId: sessionProjectId, ...result }, null, 2) }] };
    }

    case 'retrieve_record': {
      if (!sessionProjectId) {
        throw new McpError(ErrorCode.InvalidRequest, 'No active project context');
      }
      if (!permissions.includes('record:read')) {
        throw new McpError(ErrorCode.InvalidRequest, 'Missing record:read permission');
      }
      const { recordId } = args;
      const record = recordService.getRecord(recordId, sessionProjectId, { actorId: principalId, principalType, includeContent: true });
      if (!record) {
        throw new McpError(ErrorCode.InvalidRequest, 'Record not found or not accessible');
      }
      return { content: [{ type: 'text', text: JSON.stringify(record, null, 2) }] };
    }

    case 'file_knowledge': {
      if (!sessionProjectId) {
        throw new McpError(ErrorCode.InvalidRequest, 'No active project context; filing requires project scope');
      }
      if (!permissions.includes('record:create')) {
        throw new McpError(ErrorCode.InvalidRequest, 'Missing record:create permission');
      }
      const receipt = filing.file({
        ...args,
        principalId,
        principalType,
        projectId: sessionProjectId,
        ownerId: args.ownerId || principalId,
        submittedBy: args.submittedBy || principalId,
        allowGlobal: args.allowGlobal && principalType === 'owner',
      });
      if (receipt.status === 'FAILED' || receipt.status === 'ACCESS_DENIED') {
        throw new McpError(ErrorCode.InvalidRequest, receipt.reason);
      }
      return { content: [{ type: 'text', text: JSON.stringify(receipt, null, 2) }] };
    }

    case 'update_record': {
      if (!sessionProjectId) {
        throw new McpError(ErrorCode.InvalidRequest, 'No active project context');
      }
      if (!permissions.includes('record:update')) {
        throw new McpError(ErrorCode.InvalidRequest, 'Missing record:update permission');
      }
      const { recordId, changeSummary, ...updates } = args;
      const updated = recordService.updateRecord(
        recordId, sessionProjectId, updates, principalId, principalType,
        { changeSummary, forceNewVersion: true }
      );
      return { content: [{ type: 'text', text: JSON.stringify(updated, null, 2) }] };
    }

    case 'get_record_history': {
      if (!sessionProjectId) {
        throw new McpError(ErrorCode.InvalidRequest, 'No active project context');
      }
      if (!permissions.includes('record:read')) {
        throw new McpError(ErrorCode.InvalidRequest, 'Missing record:read permission');
      }
      const { recordId } = args;
      const versions = searchService.getRecordVersions ? searchService.getRecordVersions(recordId, sessionProjectId) : null;
      if (!versions) {
        const db = getDb();
        const archived = db.prepare(
          `SELECT version_id, version_number, content_hash, content_size, created_at, created_by, change_summary
           FROM record_versions WHERE record_id = ? ORDER BY version_number`
        ).all(recordId);
        const current = db.prepare(
          `SELECT version_number, content_hash, content_size, updated_at as created_at, owner_id as created_by, 'current' as change_summary
           FROM knowledge_records WHERE record_id = ? AND project_id = ?`
        ).get(recordId, sessionProjectId);
        const allVersions = [...archived];
        if (current) allVersions.push({ version_id: 'current', ...current });
        allVersions.sort((a, b) => a.version_number - b.version_number);
        return { content: [{ type: 'text', text: JSON.stringify({ versions: allVersions }, null, 2) }] };
      }
      return { content: [{ type: 'text', text: JSON.stringify({ versions }, null, 2) }] };
    }

    case 'create_handover': {
      if (!sessionProjectId && !args.projectId) {
        throw new McpError(ErrorCode.InvalidRequest, 'No project context; provide projectId');
      }
      const targetProjectId = args.projectId || sessionProjectId;
      const project = projectService.getProject(targetProjectId);
      if (!project) {
        throw new McpError(ErrorCode.InvalidRequest, 'Project not found');
      }
      if (principalType !== 'owner' && sessionProjectId !== targetProjectId) {
        throw new McpError(ErrorCode.InvalidRequest, 'Cross-project handover creation not permitted');
      }
      if (!permissions.includes('record:create')) {
        throw new McpError(ErrorCode.InvalidRequest, 'Missing record:create permission');
      }

      const handoverContent = [
        `# Handover for Project: ${project.name} (${targetProjectId})`,
        `**Agent/Principal:** ${principalId} (${principalType})`,
        `**Created:** ${new Date().toISOString()}`,
        ``,
        `## Current Task`,
        args.task || 'Not specified',
        ``,
        `## Work Completed`,
        args.workCompleted || 'None',
        ``,
        `## Decisions Made`,
        args.decisionsMade || 'None',
        ``,
        `## Relevant Files & Records`,
        (args.relevantFiles || []).length ? args.relevantFiles.map(f => `- ${f}`).join('\n') : 'None',
        ``,
        `## Outstanding Work`,
        args.outstandingWork || 'None',
        ``,
        `## Known Issues`,
        args.knownIssues || 'None',
        ``,
        `## Next Recommended Actions`,
        args.nextActions || 'None',
        ``,
        `## Knowledge References`,
        (args.knowledgeReferences || []).length ? args.knowledgeReferences.map(r => `- ${r}`).join('\n') : 'None',
      ].join('\n');

      const receipt = filing.file({
        principalId,
        principalType,
        projectId: targetProjectId,
        title: `SESSION-HANDOVER: ${args.task.slice(0, 80)}`,
        recordType: 'SESSION-HANDOVER',
        category: 'SESSION-HANDOVER',
        content: handoverContent,
        classification: 'INTERNAL',
        importance: 'HIGH',
        scope: 'PROJECT',
        ownerId: principalId,
        submittedBy: principalId,
        source: { sourceType: 'AGENT-HANDOVER', originatingAgent: principalId },
        tags: ['handover', 'session-continuity'],
      });

      if (receipt.status === 'FAILED' || receipt.status === 'ACCESS_DENIED') {
        throw new McpError(ErrorCode.InvalidRequest, receipt.reason);
      }
      return { content: [{ type: 'text', text: JSON.stringify({ ...receipt, handoverContent }, null, 2) }] };
    }

    case 'get_latest_handover': {
      if (!sessionProjectId && !args.projectId) {
        throw new McpError(ErrorCode.InvalidRequest, 'No project context; provide projectId');
      }
      const targetProjectId = args.projectId || sessionProjectId;
      if (principalType !== 'owner' && sessionProjectId !== targetProjectId) {
        throw new McpError(ErrorCode.InvalidRequest, 'Cross-project handover access not permitted');
      }
      const handovers = searchService.getHandovers ? searchService.getHandovers(targetProjectId, principalId, principalType) : null;
      if (!handovers) {
        const db = getDb();
        const rows = db.prepare(
          `SELECT * FROM knowledge_records WHERE project_id = ? AND category = 'SESSION-HANDOVER' AND deleted_at IS NULL ORDER BY updated_at DESC LIMIT 1`
        ).get(targetProjectId);
        if (!rows) {
          return { content: [{ type: 'text', text: JSON.stringify({ handover: null, message: 'No handover found' }, null, 2) }] };
        }
        const record = recordService.getRecord(rows.record_id, targetProjectId, { actorId: principalId, principalType, includeContent: true });
        return { content: [{ type: 'text', text: JSON.stringify({ handover: record }, null, 2) }] };
      }
      return { content: [{ type: 'text', text: JSON.stringify({ handover: handovers[0] }, null, 2) }] };
    }

    case 'list_projects': {
      const projects = principalType === 'owner'
        ? projectService.listProjects()
        : projectService.listProjectsForPrincipal(principalId);
      return { content: [{ type: 'text', text: JSON.stringify({ projects, count: projects.length }, null, 2) }] };
    }

    case 'get_project_context': {
      if (!sessionProjectId && !args.projectId) {
        throw new McpError(ErrorCode.InvalidRequest, 'No project context; provide projectId');
      }
      const targetProjectId = args.projectId || sessionProjectId;
      if (principalType !== 'owner' && sessionProjectId !== targetProjectId) {
        throw new McpError(ErrorCode.InvalidRequest, 'Cross-project context access not permitted');
      }
      if (!permissions.includes('record:read')) {
        throw new McpError(ErrorCode.InvalidRequest, 'Missing record:read permission');
      }
      const context = searchService.projectContext(targetProjectId, { actorId: principalId, principalType });
      return { content: [{ type: 'text', text: JSON.stringify(context, null, 2) }] };
    }

    default:
      throw new McpError(ErrorCode.MethodNotFound, `Unknown tool: ${name}`);
  }
}

function createMcpServer() {
  initializeServices();

  server = new Server(
    { name: 'alexandria', version: config.app.version },
    { capabilities: { tools: {} } }
  );

  server.setRequestHandler(ListToolsRequestSchema, async () => ({ tools: TOOLS }));

  server.setRequestHandler(CallToolRequestSchema, async (request) => {
    const { name, arguments: args } = request.params;

    const authHeader = request.authInfo?.token || request._meta?.sessionToken;
    if (!authHeader) {
      throw new McpError(ErrorCode.InvalidRequest, 'Authentication required: provide session token via auth header or sessionToken in meta');
    }

    let context;
    try {
      context = getAuthenticatedContext(authHeader);
    } catch (err) {
      if (err instanceof McpError) throw err;
      throw new McpError(ErrorCode.InvalidRequest, `Authentication failed: ${err.message}`);
    }

    try {
      return await handleToolCall(name, args, context);
    } catch (err) {
      if (err instanceof McpError) throw err;
      logger.error('MCP tool error', { tool: name, error: err.message, stack: err.stack });
      throw new McpError(ErrorCode.InternalError, `Tool execution failed: ${err.message}`);
    }
  });

  return server;
}

async function startMcpServer() {
  const mcpServer = createMcpServer();
  const transport = new StdioServerTransport();
  await mcpServer.connect(transport);
  logger.info('MCP server started on stdio');
}

if (require.main === module) {
  startMcpServer().catch((err) => {
    logger.error('MCP server failed', { error: err.message, stack: err.stack });
    process.exit(1);
  });
}

module.exports = { createMcpServer, startMcpServer, TOOLS };