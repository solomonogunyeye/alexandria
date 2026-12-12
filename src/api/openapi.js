'use strict';

const config = require('../config');

const spec = {
  openapi: '3.1.0',
  info: {
    title: 'Alexandria API',
    version: config.app.version,
    description: 'Universal AI Memory, Knowledge Management, Information Filing, Context Retrieval and Security Platform',
  },
  servers: [
    { url: config.server.baseUrl, description: 'Default server' },
  ],
  components: {
    securitySchemes: {
      cookieAuth: { type: 'apiKey', in: 'cookie', name: config.security.cookieName },
    },
    schemas: {
      Principal: {
        type: 'object',
        properties: {
          principal_id: { type: 'string' },
          principal_type: { type: 'string', enum: ['owner', 'project_admin', 'project_contributor', 'read_only_user', 'agent', 'system'] },
          auth_identifier: { type: 'string' },
          is_active: { type: 'boolean' },
          created_at: { type: 'string', format: 'date-time' },
        },
      },
      Project: {
        type: 'object',
        properties: {
          project_id: { type: 'string' },
          name: { type: 'string' },
          description: { type: 'string' },
          status: { type: 'string', enum: ['active', 'archived', 'disabled'] },
          owner_id: { type: 'string' },
          classification: { type: 'string' },
          retention_policy: { type: 'string' },
          created_at: { type: 'string', format: 'date-time' },
        },
      },
      Record: {
        type: 'object',
        properties: {
          record_id: { type: 'string' },
          project_id: { type: 'string' },
          title: { type: 'string' },
          record_type: { type: 'string' },
          category: { type: 'string' },
          classification: { type: 'string' },
          importance: { type: 'string' },
          scope: { type: 'string' },
          owner_id: { type: 'string' },
          lifecycle_status: { type: 'string' },
          approval_status: { type: 'string' },
          version: { type: 'integer' },
          content_hash: { type: 'string' },
          content_size: { type: 'integer' },
          created_at: { type: 'string', format: 'date-time' },
          updated_at: { type: 'string', format: 'date-time' },
          content: { type: 'string', description: 'Only included when includeContent=true' },
        },
      },
      SearchResult: {
        type: 'object',
        properties: {
          results: { type: 'array', items: { $ref: '#/components/schemas/Record' } },
          total: { type: 'integer' },
          limit: { type: 'integer' },
          offset: { type: 'integer' },
        },
      },
      FilingReceipt: {
        type: 'object',
        properties: {
          status: { type: 'string', enum: ['SAVED', 'UPDATED', 'ALREADY_EXISTS', 'PENDING_APPROVAL', 'QUARANTINED', 'REJECTED', 'FAILED', 'ACCESS_DENIED'] },
          reason: { type: 'string' },
          receipt_id: { type: 'string' },
          issued_at: { type: 'string', format: 'date-time' },
          record_id: { type: 'string' },
          project_id: { type: 'string' },
          version: { type: 'integer' },
          content_hash: { type: 'string' },
          classification: { type: 'string' },
          scope: { type: 'string' },
          approval_status: { type: 'string' },
          lifecycle_status: { type: 'string' },
        },
      },
      Backup: {
        type: 'object',
        properties: {
          backup_id: { type: 'string' },
          created_at: { type: 'string', format: 'date-time' },
          archive_hash: { type: 'string' },
          record_count: { type: 'integer' },
        },
      },
      Error: {
        type: 'object',
        properties: {
          error: { type: 'string' },
          reason: { type: 'string' },
        },
      },
    },
  },
  security: [{ cookieAuth: [] }],
  paths: {
    '/api/v1/health': {
      get: {
        summary: 'Health check',
        responses: { '200': { description: 'Healthy', content: { 'application/json': { schema: { type: 'object' } } } }, '503': { description: 'Unhealthy' } },
      },
    },
    '/api/v1/auth/login': {
      post: {
        summary: 'Authenticate and create session',
        requestBody: { required: true, content: { 'application/json': { schema: { type: 'object', required: ['authIdentifier', 'password'], properties: { authIdentifier: { type: 'string' }, password: { type: 'string' }, projectId: { type: 'string' } } } } } },
        responses: { '200': { description: 'Session created' }, '401': { $ref: '#/components/schemas/Error' }, '403': { $ref: '#/components/schemas/Error' } },
      },
    },
    '/api/v1/auth/logout': {
      post: { summary: 'Logout and revoke session', responses: { '200': { description: 'Logged out' } } },
    },
    '/api/v1/auth/session': {
      get: { summary: 'Get current session', responses: { '200': { description: 'Session info' }, '401': { $ref: '#/components/schemas/Error' } } },
    },
    '/api/v1/principals': {
      get: { summary: 'List principals', security: [{ cookieAuth: [] }], responses: { '200': { description: 'List of principals' }, '401': { $ref: '#/components/schemas/Error' } } },
      post: { summary: 'Register principal', requestBody: { required: true, content: { 'application/json': { schema: { type: 'object', required: ['principalType', 'authIdentifier', 'password'], properties: { principalType: { type: 'string', enum: ['owner', 'project_admin', 'project_contributor', 'read_only_user', 'agent'] }, authIdentifier: { type: 'string' }, password: { type: 'string' } } } } } }, responses: { '201': { description: 'Principal created' }, '400': { $ref: '#/components/schemas/Error' }, '409': { $ref: '#/components/schemas/Error' } } },
    },
    '/api/v1/projects': {
      get: { summary: 'List projects', security: [{ cookieAuth: [] }], responses: { '200': { description: 'List of projects' }, '401': { $ref: '#/components/schemas/Error' } } },
      post: { summary: 'Create project', security: [{ cookieAuth: [] }], requestBody: { required: true, content: { 'application/json': { schema: { type: 'object', required: ['name'], properties: { name: { type: 'string' }, description: { type: 'string' }, classification: { type: 'string', enum: ['PUBLIC', 'INTERNAL', 'CONFIDENTIAL', 'RESTRICTED'] }, retentionPolicy: { type: 'string' } } } } } }, responses: { '201': { description: 'Project created' }, '400': { $ref: '#/components/schemas/Error' }, '401': { $ref: '#/components/schemas/Error' } } },
    },
    '/api/v1/projects/{projectId}': {
      get: { summary: 'Get project with members', security: [{ cookieAuth: [] }], parameters: [{ name: 'projectId', in: 'path', required: true, schema: { type: 'string' } }], responses: { '200': { description: 'Project with members' }, '401': { $ref: '#/components/schemas/Error' }, '403': { $ref: '#/components/schemas/Error' }, '404': { $ref: '#/components/schemas/Error' } } },
      patch: { summary: 'Update project', security: [{ cookieAuth: [] }], parameters: [{ name: 'projectId', in: 'path', required: true, schema: { type: 'string' } }], requestBody: { required: true, content: { 'application/json': { schema: { type: 'object', properties: { name: { type: 'string' }, description: { type: 'string' }, status: { type: 'string', enum: ['active', 'archived', 'disabled'] }, classification: { type: 'string', enum: ['PUBLIC', 'INTERNAL', 'CONFIDENTIAL', 'RESTRICTED'] }, retentionPolicy: { type: 'string' } } } } } }, responses: { '200': { description: 'Project updated' }, '400': { $ref: '#/components/schemas/Error' }, '401': { $ref: '#/components/schemas/Error' } } },
    },
    '/api/v1/projects/{projectId}/members': {
      post: { summary: 'Add member to project', security: [{ cookieAuth: [] }], parameters: [{ name: 'projectId', in: 'path', required: true, schema: { type: 'string' } }], requestBody: { required: true, content: { 'application/json': { schema: { type: 'object', required: ['principalId', 'role'], properties: { principalId: { type: 'string' }, role: { type: 'string', enum: ['project_admin', 'project_contributor', 'read_only_user'] }, expiresAt: { type: 'string' } } } } } }, responses: { '201': { description: 'Member added' }, '400': { $ref: '#/components/schemas/Error' }, '401': { $ref: '#/components/schemas/Error' } } },
    },
    '/api/v1/projects/{projectId}/members/{memberId}': {
      delete: { summary: 'Remove member from project', security: [{ cookieAuth: [] }], parameters: [{ name: 'projectId', in: 'path', required: true, schema: { type: 'string' } }, { name: 'memberId', in: 'path', required: true, schema: { type: 'string' } }], responses: { '200': { description: 'Member removed' }, '401': { $ref: '#/components/schemas/Error' }, '404': { $ref: '#/components/schemas/Error' } } },
    },
    '/api/v1/knowledge': {
      post: { summary: 'File a knowledge record', security: [{ cookieAuth: [] }], requestBody: { required: true, content: { 'application/json': { schema: { type: 'object', required: ['title', 'recordType', 'category', 'content'], properties: { title: { type: 'string' }, recordType: { type: 'string' }, category: { type: 'string' }, content: { type: 'string' }, classification: { type: 'string', enum: ['PUBLIC', 'INTERNAL', 'CONFIDENTIAL', 'RESTRICTED'] }, importance: { type: 'string', enum: ['CRITICAL', 'HIGH', 'NORMAL', 'LOW', 'TEMPORARY'] }, scope: { type: 'string', enum: ['GLOBAL', 'USER', 'PROJECT', 'SHARED', 'QUARANTINED'] }, source: { type: 'object' }, labels: { type: 'array', items: { type: 'string' } }, tags: { type: 'array', items: { type: 'string' } }, retentionPolicy: { type: 'string' }, expiresAt: { type: 'string' }, accessPolicy: { type: 'object' }, idempotencyKey: { type: 'string' }, allowGlobal: { type: 'boolean' } } } } } }, responses: { '201': { description: 'Filing receipt' }, '400': { $ref: '#/components/schemas/Error' }, '401': { $ref: '#/components/schemas/Error' }, '403': { $ref: '#/components/schemas/Error' } } },
    },
    '/api/v1/knowledge/{recordId}': {
      get: { summary: 'Get knowledge record', security: [{ cookieAuth: [] }], parameters: [{ name: 'recordId', in: 'path', required: true, schema: { type: 'string' } }, { name: 'projectId', in: 'query', required: true, schema: { type: 'string' } }], responses: { '200': { description: 'Record with content' }, '401': { $ref: '#/components/schemas/Error' }, '404': { $ref: '#/components/schemas/Error' } } },
      patch: { summary: 'Update knowledge record', security: [{ cookieAuth: [] }], parameters: [{ name: 'recordId', in: 'path', required: true, schema: { type: 'string' } }], requestBody: { required: true, content: { 'application/json': { schema: { type: 'object', properties: { content: { type: 'string' }, title: { type: 'string' }, classification: { type: 'string', enum: ['PUBLIC', 'INTERNAL', 'CONFIDENTIAL', 'RESTRICTED'] }, lifecycleStatus: { type: 'string' }, approvalStatus: { type: 'string' }, changeSummary: { type: 'string' } } } } } }, responses: { '200': { description: 'Updated record' }, '400': { $ref: '#/components/schemas/Error' }, '401': { $ref: '#/components/schemas/Error' } } },
      delete: { summary: 'Soft delete knowledge record', security: [{ cookieAuth: [] }], parameters: [{ name: 'recordId', in: 'path', required: true, schema: { type: 'string' } }], requestBody: { content: { 'application/json': { schema: { type: 'object', properties: { reason: { type: 'string' } } } } } }, responses: { '200': { description: 'Record deleted' }, '400': { $ref: '#/components/schemas/Error' }, '401': { $ref: '#/components/schemas/Error' } } },
    },
    '/api/v1/knowledge/{recordId}/versions': {
      get: { summary: 'Get record version history', security: [{ cookieAuth: [] }], parameters: [{ name: 'recordId', in: 'path', required: true, schema: { type: 'string' } }, { name: 'projectId', in: 'query', required: true, schema: { type: 'string' } }], responses: { '200': { description: 'Version history' }, '400': { $ref: '#/components/schemas/Error' }, '401': { $ref: '#/components/schemas/Error' }, '404': { $ref: '#/components/schemas/Error' } } },
    },
    '/api/v1/search': {
      get: { summary: 'Search knowledge records', security: [{ cookieAuth: [] }], parameters: [{ name: 'query', in: 'query', schema: { type: 'string' } }, { name: 'projectId', in: 'query', required: true, schema: { type: 'string' } }, { name: 'type', in: 'query', schema: { type: 'string', enum: ['exact', 'fulltext', 'metadata'], default: 'fulltext' } }, { name: 'limit', in: 'query', schema: { type: 'integer', minimum: 1, maximum: 200, default: 25 } }, { name: 'offset', in: 'query', schema: { type: 'integer', minimum: 0, default: 0 } }, { name: 'field', in: 'query', schema: { type: 'string', default: 'title' } }, { name: 'record_type', in: 'query', schema: { type: 'string' } }, { name: 'category', in: 'query', schema: { type: 'string' } }, { name: 'classification', in: 'query', schema: { type: 'string' } }, { name: 'scope', in: 'query', schema: { type: 'string' } }, { name: 'lifecycle_status', in: 'query', schema: { type: 'string' } }, { name: 'approval_status', in: 'query', schema: { type: 'string' } }, { name: 'owner_id', in: 'query', schema: { type: 'string' } }], responses: { '200': { description: 'Search results', content: { 'application/json': { schema: { $ref: '#/components/schemas/SearchResult' } } } }, '400': { $ref: '#/components/schemas/Error' }, '401': { $ref: '#/components/schemas/Error' } } },
    },
    '/api/v1/projects/{projectId}/context': {
      get: { summary: 'Get project context assembly', security: [{ cookieAuth: [] }], parameters: [{ name: 'projectId', in: 'path', required: true, schema: { type: 'string' } }], responses: { '200': { description: 'Project context' }, '401': { $ref: '#/components/schemas/Error' }, '403': { $ref: '#/components/schemas/Error' }, '404': { $ref: '#/components/schemas/Error' } } },
    },
    '/api/v1/sharing': {
      get: { summary: 'List sharing grants by current principal', security: [{ cookieAuth: [] }], responses: { '200': { description: 'List of grants' }, '401': { $ref: '#/components/schemas/Error' } } },
      post: { summary: 'Create sharing grant', security: [{ cookieAuth: [] }], requestBody: { required: true, content: { 'application/json': { schema: { type: 'object', required: ['recordId', 'granteeId', 'grantType', 'scope'], properties: { recordId: { type: 'string' }, granteeId: { type: 'string' }, grantType: { type: 'string', enum: ['one-time', 'time-limited', 'record-specific', 'read-only'] }, scope: { type: 'string' }, operations: { type: 'array', items: { type: 'string' }, default: ['read'] }, expiresAt: { type: 'string' }, maxUses: { type: 'integer' } } } } } }, responses: { '201': { description: 'Grant created' }, '400': { $ref: '#/components/schemas/Error' }, '401': { $ref: '#/components/schemas/Error' }, '404': { $ref: '#/components/schemas/Error' } } },
    },
    '/api/v1/sharing/{grantId}': {
      delete: { summary: 'Revoke sharing grant', security: [{ cookieAuth: [] }], parameters: [{ name: 'grantId', in: 'path', required: true, schema: { type: 'string' } }], responses: { '200': { description: 'Grant revoked' }, '401': { $ref: '#/components/schemas/Error' }, '404': { $ref: '#/components/schemas/Error' } } },
    },
    '/api/v1/audit': {
      get: { summary: 'Get audit events', security: [{ cookieAuth: [] }], parameters: [{ name: 'limit', in: 'query', schema: { type: 'integer', minimum: 1, maximum: 1000, default: 100 } }, { name: 'offset', in: 'query', schema: { type: 'integer', minimum: 0, default: 0 } }], responses: { '200': { description: 'Audit events' }, '401': { $ref: '#/components/schemas/Error' } } },
    },
    '/api/v1/audit/verify': {
      get: { summary: 'Verify audit chain integrity', security: [{ cookieAuth: [] }], responses: { '200': { description: 'Verification result' }, '401': { $ref: '#/components/schemas/Error' } } },
    },
    '/api/v1/backup': {
      post: { summary: 'Create encrypted backup', security: [{ cookieAuth: [] }], responses: { '201': { description: 'Backup created' }, '401': { $ref: '#/components/schemas/Error' }, '500': { $ref: '#/components/schemas/Error' } } },
    },
    '/api/v1/backup/verify': {
      post: { summary: 'Verify backup integrity', security: [{ cookieAuth: [] }], requestBody: { required: true, content: { 'application/json': { schema: { type: 'object', required: ['backupId'], properties: { backupId: { type: 'string' } } } } } }, responses: { '200': { description: 'Verification result' }, '400': { $ref: '#/components/schemas/Error' }, '401': { $ref: '#/components/schemas/Error' } } },
    },
    '/api/v1/backup/restore': {
      post: { summary: 'Restore from backup', security: [{ cookieAuth: [] }], requestBody: { required: true, content: { 'application/json': { schema: { type: 'object', required: ['backupId'], properties: { backupId: { type: 'string' } } } } } }, responses: { '200': { description: 'Restore result' }, '400': { $ref: '#/components/schemas/Error' }, '401': { $ref: '#/components/schemas/Error' }, '500': { $ref: '#/components/schemas/Error' } } },
    },
  },
};

module.exports = { spec };