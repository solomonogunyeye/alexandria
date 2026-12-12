'use strict';

const crypto = require('node:crypto');
const { z } = require('zod');
const express = require('express');
const principalService = require('../auth/principal-service');
const sessionService = require('../auth/session-service');
const authorization = require('../auth/authorization');
const projectService = require('../project/project-service');
const recordService = require('../knowledge/record-service');
const filing = require('../knowledge/filing');
const searchService = require('../search/search-service');
const { log } = require('../audit/audit-logger');
const backupService = require('../backup/backup-service');
const logger = require('../logger');

// ---------------------------------------------------------------------------
// Validation schemas
// ---------------------------------------------------------------------------
const LoginSchema = z.object({
  authIdentifier: z.string().min(1),
  password: z.string().min(1),
  projectId: z.string().optional(),
});

const RegisterSchema = z.object({
  principalType: z.enum(['owner', 'project_admin', 'project_contributor', 'read_only_user', 'agent']),
  authIdentifier: z.string().min(1),
  password: z.string().min(8),
});

const CreateProjectSchema = z.object({
  name: z.string().min(1).max(200),
  description: z.string().max(2000).optional(),
  classification: z.enum(['PUBLIC', 'INTERNAL', 'CONFIDENTIAL', 'RESTRICTED']).optional(),
  retentionPolicy: z.string().optional(),
});

const FileRecordSchema = z.object({
  title: z.string().min(1).max(500),
  recordType: z.string().min(1).max(100),
  category: z.string().min(1).max(100),
  content: z.string().min(1),
  classification: z.enum(['PUBLIC', 'INTERNAL', 'CONFIDENTIAL', 'RESTRICTED']).optional(),
  importance: z.enum(['CRITICAL', 'HIGH', 'NORMAL', 'LOW', 'TEMPORARY']).optional(),
  scope: z.enum(['GLOBAL', 'USER', 'PROJECT', 'SHARED', 'QUARANTINED']).optional(),
  ownerId: z.string().optional(),
  submittedBy: z.string().optional(),
  source: z.object({
    sourceType: z.string().optional(),
    sourceReference: z.string().optional(),
    originatingModel: z.string().optional(),
    originatingAgent: z.string().optional(),
    confidence: z.number().min(0).max(1).optional(),
  }).optional(),
  labels: z.array(z.string()).optional(),
  tags: z.array(z.string()).optional(),
  retentionPolicy: z.string().optional(),
  expiresAt: z.string().optional(),
  accessPolicy: z.record(z.array(z.string())).optional(),
  idempotencyKey: z.string().optional(),
  allowGlobal: z.boolean().optional(),
});

const UpdateRecordSchema = z.object({
  content: z.string().optional(),
  title: z.string().min(1).max(500).optional(),
  classification: z.enum(['PUBLIC', 'INTERNAL', 'CONFIDENTIAL', 'RESTRICTED']).optional(),
  lifecycleStatus: z.enum([
    'INGESTED', 'CLASSIFICATION_PENDING', 'CLASSIFIED', 'UNDER_REVIEW', 'APPROVED',
    'ACTIVE', 'SUPERSEDED', 'REVOKED', 'ARCHIVED', 'QUARANTINED',
  ]).optional(),
  approvalStatus: z.enum(['pending', 'approved', 'rejected', 'revoked']).optional(),
  changeSummary: z.string().optional(),
});

const SearchSchema = z.object({
  query: z.string().optional(),
  type: z.enum(['exact', 'fulltext', 'metadata']).default('fulltext'),
  field: z.string().default('title'),
  limit: z.coerce.number().min(1).max(200).default(25),
  offset: z.coerce.number().min(0).default(0),
  record_type: z.string().optional(),
  category: z.string().optional(),
  classification: z.string().optional(),
  scope: z.string().optional(),
  lifecycle_status: z.string().optional(),
  approval_status: z.string().optional(),
  owner_id: z.string().optional(),
});

const ShareSchema = z.object({
  recordId: z.string().min(1),
  granteeId: z.string().min(1),
  grantType: z.enum(['one-time', 'time-limited', 'record-specific', 'read-only']),
  scope: z.string().min(1),
  operations: z.array(z.string()).default(['read']),
  expiresAt: z.string().optional(),
  maxUses: z.coerce.number().int().positive().optional(),
});

function requireAuth(req, res, next) {
  if (!req.session) {
    return res.status(401).json({ error: 'authentication_required', reason: 'no valid session' });
  }
  next();
}

function requirePermission(operation) {
  return (req, res, next) => {
    if (!req.session) {
      return res.status(401).json({ error: 'authentication_required', reason: 'no valid session' });
    }
    if (!req.permissions.includes(operation)) {
      return res.status(403).json({
        error: 'authorization_denied',
        reason: `missing permission: ${operation}`,
        project: req.project ? req.project.project_id : null,
      });
    }
    next();
  };
}

function requireProjectContext(req, res, next) {
  if (!req.project) {
    return res.status(403).json({ error: 'no_project_context', reason: 'no active project context' });
  }
  next();
}

function configSecurity() {
  return require('../config').security;
}

module.exports = function mountRoutes(authenticationMiddleware) {
  const router = express.Router();

  // =========================================================================
  // Authentication
  // =========================================================================
  router.post('/auth/login', async (req, res) => {
    const parsed = LoginSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'invalid_request', details: parsed.error.flatten() });
    }
    const { authIdentifier, password, projectId } = parsed.data;

    const auth = principalService.authenticatePrincipal(authIdentifier, password);
    if (!auth.ok) {
      return res.status(401).json({ error: 'authentication_failed', reason: auth.reason });
    }

    const principal = auth.principal;
    const principalId = principal.principal_id;
    const targetProjectId = projectId || req.headers['x-active-project'];

    let project = null;
    let permissions = [];
    if (targetProjectId) {
      const proj = projectService.getProject(targetProjectId);
      if (!proj) {
        return res.status(403).json({ error: 'project_not_found' });
      }
      if (proj.status !== 'active') {
        return res.status(403).json({ error: 'project_not_active', status: proj.status });
      }
      const member = require('../db').getDb()
        .prepare(
          `SELECT pm.role FROM project_members pm
           WHERE pm.project_id = @projectId AND pm.principal_id = @principalId AND pm.revoked_at IS NULL
             AND (pm.expires_at IS NULL OR pm.expires_at > @now)`
        )
        .get({ projectId: targetProjectId, principalId, now: new Date().toISOString() });
      if (!member && principal.principal_type !== 'owner') {
        return res.status(403).json({ error: 'no_project_membership' });
      }
      project = proj;
      permissions = principal.principal_type === 'owner'
        ? authorization.OWNER_PERMISSIONS.slice()
        : authorization.effectivePermissions(principalId, targetProjectId);
    } else if (principal.principal_type === 'owner') {
      // Owner is a global principal: can create projects and manage the system
      // even without an active project context (fail-closed for everyone else).
      permissions = authorization.OWNER_PERMISSIONS.slice();
    }

    const session = sessionService.createSession({
      principalId,
      projectId: targetProjectId || null,
      permissions,
    });

    res.cookie(configSecurity().cookieName, session.sessionToken, {
      httpOnly: true,
      sameSite: configSecurity().cookieSameSite,
      secure: configSecurity().cookieSecure,
      path: '/',
      maxAge: 1000 * 60 * 60 * 8,
    });

    log({
      actorId: principalId,
      principalType: principal.principal_type,
      projectId: targetProjectId || null,
      operation: 'login',
      authorizationDecision: 'allowed',
      details: { projectId: targetProjectId || null },
    });

    return res.json({
      sessionId: session.sessionId,
      expiresAt: session.expiresAt,
      principal: session.principal,
      project: session.project,
      permissions: session.permissions,
    });
  });

  router.post('/auth/logout', (req, res) => {
    if (req.session) {
      sessionService.revokeSession(req.session.sessionId, req.principal.principalId, 'user logout');
    }
    res.clearCookie(configSecurity().cookieName, {
      httpOnly: true,
      sameSite: configSecurity().cookieSameSite,
      secure: configSecurity().cookieSecure,
      path: '/',
    });
    return res.json({ ok: true });
  });

  router.get('/auth/session', (req, res) => {
    if (!req.session) {
      return res.status(401).json({ error: 'authentication_required' });
    }
    return res.json({
      sessionId: req.session.sessionId,
      principal: req.principal,
      project: req.project,
      permissions: req.permissions,
      expiresAt: req.session.expiresAt,
    });
  });

  // =========================================================================
  // Principals (admin)
  // =========================================================================
  router.post('/principals', (req, res) => {
    // Bootstrap: if no principals exist yet, allow first registration without
    // an existing session (first principal is the owner).
    const existing = principalService.listPrincipals({ activeOnly: false });
    if (existing.length > 0) {
      if (!req.session || !req.permissions.includes('principal:manage')) {
        return res.status(401).json({ error: 'authentication_required' });
      }
    }
    const parsed = RegisterSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'invalid_request', details: parsed.error.flatten() });
    }
    try {
      const principal = principalService.registerPrincipal({
        principalType: parsed.data.principalType,
        authIdentifier: parsed.data.authIdentifier,
        password: parsed.data.password,
      });
      return res.status(201).json({ principal });
    } catch (err) {
      return res.status(409).json({ error: err.message });
    }
  });

  router.get('/principals', (req, res) => {
    if (!req.session || !req.permissions.includes('principal:manage')) {
      return res.status(401).json({ error: 'authentication_required' });
    }
    return res.json({ principals: principalService.listPrincipals() });
  });

  // =========================================================================
  // Projects
  // =========================================================================
  router.post('/projects', (req, res) => {
    if (!req.session || !req.permissions.includes('project:write')) {
      return res.status(401).json({ error: 'authentication_required' });
    }
    const parsed = CreateProjectSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'invalid_request', details: parsed.error.flatten() });
    }
    try {
      const project = projectService.createProject({
        name: parsed.data.name,
        description: parsed.data.description,
        ownerId: req.principal.principalId,
        classification: parsed.data.classification || 'INTERNAL',
        retentionPolicy: parsed.data.retentionPolicy || '90 days',
      });
      return res.status(201).json({ project });
    } catch (err) {
      return res.status(400).json({ error: err.message });
    }
  });

  router.get('/projects', (req, res) => {
    if (!req.session) {
      return res.status(401).json({ error: 'authentication_required' });
    }
    const projects = req.principal.principalType === 'owner'
      ? projectService.listProjects()
      : projectService.listProjectsForPrincipal(req.principal.principalId);
    return res.json({ projects });
  });

  router.get('/projects/:projectId', (req, res) => {
    if (!req.session) return res.status(401).json({ error: 'authentication_required' });
    const project = projectService.getProject(req.params.projectId);
    if (!project) return res.status(404).json({ error: 'project_not_found' });
    if (req.principal.principalType !== 'owner' && project.project_id !== req.session.projectId) {
      return res.status(403).json({ error: 'cross_project_access_denied' });
    }
    const members = projectService.listMembers(project.project_id);
    return res.json({ project, members });
  });

  router.patch('/projects/:projectId', (req, res) => {
    if (!req.session || !req.permissions.includes('project:write')) {
      return res.status(401).json({ error: 'authentication_required' });
    }
    try {
      const project = projectService.updateProject(req.params.projectId, req.body, req.principal.principalId);
      return res.json({ project });
    } catch (err) {
      return res.status(400).json({ error: err.message });
    }
  });

  router.post('/projects/:projectId/members', (req, res) => {
    if (!req.session || !req.permissions.includes('project:write')) {
      return res.status(401).json({ error: 'authentication_required' });
    }
    const schema = z.object({
      principalId: z.string().min(1),
      role: z.enum(['project_admin', 'project_contributor', 'read_only_user']),
      expiresAt: z.string().optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'invalid_request', details: parsed.error.flatten() });
    }
    try {
      const member = projectService.addMember(
        req.params.projectId, parsed.data.principalId, parsed.data.role,
        req.principal.principalId, parsed.data.expiresAt
      );
      return res.status(201).json({ member });
    } catch (err) {
      return res.status(400).json({ error: err.message });
    }
  });

  router.delete('/projects/:projectId/members/:memberId', (req, res) => {
    if (!req.session || !req.permissions.includes('project:write')) {
      return res.status(401).json({ error: 'authentication_required' });
    }
    try {
      projectService.removeMember(req.params.projectId, req.params.memberId, req.principal.principalId);
      return res.json({ ok: true });
    } catch (err) {
      return res.status(400).json({ error: err.message });
    }
  });

  // =========================================================================
  // Knowledge: filing
  // =========================================================================
  router.post('/knowledge', (req, res) => {
    if (!req.session || !req.permissions.includes('record:create')) {
      return res.status(401).json({ error: 'authentication_required' });
    }
    if (!req.project) {
      return res.status(403).json({ error: 'no_project_context', reason: 'no active project context' });
    }
    const parsed = FileRecordSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'invalid_request', details: parsed.error.flatten() });
    }
    try {
      const receipt = filing.file({
        idempotencyKey: parsed.data.idempotencyKey,
        principalId: req.principal.principalId,
        principalType: req.principal.principalType,
        projectId: req.session.projectId,
        title: parsed.data.title,
        recordType: parsed.data.recordType,
        category: parsed.data.category,
        content: parsed.data.content,
        classification: parsed.data.classification,
        importance: parsed.data.importance,
        scope: parsed.data.scope || 'PROJECT',
        ownerId: parsed.data.ownerId || req.principal.principalId,
        submittedBy: parsed.data.submittedBy || req.principal.principalId,
        source: parsed.data.source,
        labels: parsed.data.labels,
        tags: parsed.data.tags,
        retentionPolicy: parsed.data.retentionPolicy,
        expiresAt: parsed.data.expiresAt,
        accessPolicy: parsed.data.accessPolicy,
        allowGlobal: parsed.data.allowGlobal && req.principal.principalType === 'owner',
      });
      if (receipt.status === 'FAILED' || receipt.status === 'ACCESS_DENIED') {
        return res.status(400).json({ error: receipt.reason, receipt });
      }
      return res.status(201).json({ receipt });
    } catch (err) {
      return res.status(400).json({ error: err.message });
    }
  });

  router.get('/knowledge/:recordId', (req, res) => {
    if (!req.session || !req.permissions.includes('record:read')) {
      return res.status(401).json({ error: 'authentication_required' });
    }
    const { recordId } = req.params;
    const projectId = req.query.projectId || (req.session ? req.session.projectId : null);
    if (!projectId) {
      return res.status(400).json({ error: 'project_context_required' });
    }
    const record = recordService.getRecord(recordId, projectId, {
      actorId: req.principal.principalId,
      principalType: req.principal.principalType,
      includeContent: true,
    });
    if (!record) return res.status(404).json({ error: 'record_not_found' });
    return res.json({ record });
  });

  router.patch('/knowledge/:recordId', (req, res) => {
    if (!req.session || !req.permissions.includes('record:update')) {
      return res.status(401).json({ error: 'authentication_required' });
    }
    if (!req.project) {
      return res.status(403).json({ error: 'no_project_context' });
    }
    const parsed = UpdateRecordSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'invalid_request', details: parsed.error.flatten() });
    }
    try {
      const updated = recordService.updateRecord(
        req.params.recordId,
        req.session.projectId,
        { ...parsed.data, changeSummary: parsed.data.changeSummary },
        req.principal.principalId,
        req.principal.principalType
      );
      return res.json({ record: updated });
    } catch (err) {
      return res.status(400).json({ error: err.message });
    }
  });

  router.delete('/knowledge/:recordId', (req, res) => {
    if (!req.session || !req.permissions.includes('record:delete')) {
      return res.status(401).json({ error: 'authentication_required' });
    }
    if (!req.project) {
      return res.status(403).json({ error: 'no_project_context' });
    }
    try {
      const result = recordService.softDeleteRecord(
        req.params.recordId, req.session.projectId, req.principal.principalId, req.principal.principalType,
        req.body.reason
      );
      return res.json({ result });
    } catch (err) {
      return res.status(400).json({ error: err.message });
    }
  });

  // =========================================================================
  // Search
  // =========================================================================
  router.get('/search', (req, res) => {
    if (!req.session || !req.permissions.includes('record:read')) {
      return res.status(401).json({ error: 'authentication_required' });
    }
    const parsed = SearchSchema.safeParse(req.query);
    if (!parsed.success) {
      return res.status(400).json({ error: 'invalid_request', details: parsed.error.flatten() });
    }
    const projectId = req.query.projectId || (req.session ? req.session.projectId : null);
    if (!projectId) {
      return res.status(400).json({ error: 'project_context_required' });
    }
    const filters = {};
    for (const key of ['record_type', 'category', 'classification', 'scope', 'lifecycle_status', 'approval_status', 'owner_id']) {
      if (parsed.data[key] !== undefined) filters[key] = parsed.data[key];
    }

    let result;
    if (parsed.data.type === 'exact') {
      result = searchService.exactSearch(projectId, {
        query: parsed.data.query || '',
        field: parsed.data.field,
        limit: parsed.data.limit,
        offset: parsed.data.offset,
        actorId: req.principal.principalId,
        principalType: req.principal.principalType,
      });
    } else if (parsed.data.type === 'metadata') {
      result = searchService.metadataSearch(projectId, {
        filters,
        limit: parsed.data.limit,
        offset: parsed.data.offset,
        actorId: req.principal.principalId,
        principalType: req.principal.principalType,
      });
    } else {
      result = searchService.fullTextSearch(projectId, {
        query: parsed.data.query || '',
        limit: parsed.data.limit,
        offset: parsed.data.offset,
        actorId: req.principal.principalId,
        principalType: req.principal.principalType,
      });
    }
    return res.json({ projectId, ...result });
  });

  // =========================================================================
  // Project context assembly
  // =========================================================================
  router.get('/projects/:projectId/context', (req, res) => {
    if (!req.session || !req.permissions.includes('record:read')) {
      return res.status(401).json({ error: 'authentication_required' });
    }
    const project = projectService.getProject(req.params.projectId);
    if (!project) {
      return res.status(404).json({ error: 'project_not_found' });
    }
    if (project.status !== 'active') {
      return res.status(403).json({ error: 'project_not_active', status: project.status });
    }
    // Project-scoped context retrieval: non-owners must be in the same project session.
    if (req.principal.principalType !== 'owner' && req.session.projectId !== req.params.projectId) {
      return res.status(403).json({ error: 'cross_project_access_denied' });
    }
    const context = searchService.projectContext(req.params.projectId, {
      actorId: req.principal.principalId,
      principalType: req.principal.principalType,
    });
    return res.json(context);
  });

  // =========================================================================
  // Versions
  // =========================================================================
  router.get('/knowledge/:recordId/versions', (req, res) => {
    if (!req.session || !req.permissions.includes('record:read')) {
      return res.status(401).json({ error: 'authentication_required' });
    }
    const db = require('../db').getDb();
    const projectId = req.query.projectId || (req.session ? req.session.projectId : null);
    if (!projectId) {
      return res.status(400).json({ error: 'project_context_required' });
    }
    // Cross-project isolation: verify the record exists in the requesting project.
    const record = db.prepare(
      'SELECT record_id FROM knowledge_records WHERE record_id = ? AND project_id = ? AND deleted_at IS NULL'
    ).get(req.params.recordId, projectId);
    if (!record) {
      return res.status(404).json({ error: 'record_not_found' });
    }
    // Combine archived versions from record_versions with the current version from knowledge_records
    const archived = db.prepare(
      `SELECT version_id, version_number, content_hash, content_size, created_at, created_by, change_summary
       FROM record_versions WHERE record_id = ? ORDER BY version_number`
    ).all(req.params.recordId);
    const current = db.prepare(
      `SELECT version_number, content_hash, content_size, updated_at as created_at, owner_id as created_by, 'current' as change_summary
       FROM knowledge_records WHERE record_id = ? AND project_id = ?`
    ).get(req.params.recordId, projectId);
    const allVersions = [...archived];
    if (current) {
      allVersions.push({ version_id: 'current', ...current });
    }
    allVersions.sort((a, b) => a.version_number - b.version_number);
    return res.json({ versions: allVersions });
  });

  // =========================================================================
  // Sharing grants
  // =========================================================================
  router.post('/sharing', (req, res) => {
    if (!req.session || !req.permissions.includes('record:share')) {
      return res.status(401).json({ error: 'authentication_required' });
    }
    if (!req.project) {
      return res.status(403).json({ error: 'no_project_context' });
    }
    const parsed = ShareSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'invalid_request', details: parsed.error.flatten() });
    }
    const db = require('../db').getDb();
    const record = db.prepare('SELECT * FROM knowledge_records WHERE record_id = ? AND project_id = ?').get(
      parsed.data.recordId, req.session.projectId
    );
    if (!record) return res.status(404).json({ error: 'record_not_found' });

    const grantId = `grant_${crypto.randomUUID()}`;
    db.prepare(
      `INSERT INTO sharing_grants
         (grant_id, record_id, grantor_id, grantee_id, grant_type, scope, operations, expires_at, max_uses)
       VALUES (@grantId, @recordId, @grantorId, @granteeId, @grantType, @scope, @operations, @expiresAt, @maxUses)`
    ).run({
      grantId,
      recordId: parsed.data.recordId,
      grantorId: req.principal.principalId,
      granteeId: parsed.data.granteeId,
      grantType: parsed.data.grantType,
      scope: parsed.data.scope,
      operations: JSON.stringify(parsed.data.operations),
      expiresAt: parsed.data.expiresAt || null,
      maxUses: parsed.data.maxUses || null,
    });

    log({
      actorId: req.principal.principalId,
      principalType: req.principal.principalType,
      projectId: req.session.projectId,
      operation: 'share_grant',
      authorizationDecision: 'allowed',
      targetRecordId: parsed.data.recordId,
      details: { granteeId: parsed.data.granteeId, grantType: parsed.data.grantType, grantId },
    });

    return res.status(201).json({ grantId });
  });

  router.get('/sharing', (req, res) => {
    if (!req.session || !req.permissions.includes('record:share')) {
      return res.status(401).json({ error: 'authentication_required' });
    }
    const db = require('../db').getDb();
    const grants = db.prepare(
      `SELECT sg.*, pr.auth_identifier AS grantee_identifier
       FROM sharing_grants sg
       JOIN principals pr ON pr.principal_id = sg.grantee_id
       WHERE sg.grantor_id = ?
       ORDER BY sg.granted_at DESC`
    ).all(req.principal.principalId);
    return res.json({ grants: grants.map((g) => ({ ...g, operations: JSON.parse(g.operations || '[]') })) });
  });

  router.delete('/sharing/:grantId', (req, res) => {
    if (!req.session || !req.permissions.includes('record:share')) {
      return res.status(401).json({ error: 'authentication_required' });
    }
    const revoked = authorization.revokeSharingGrant(req.params.grantId, req.principal.principalId, 'api revocation');
    if (!revoked) return res.status(404).json({ error: 'grant_not_found' });
    return res.json({ ok: true });
  });

  // =========================================================================
  // Audit
  // =========================================================================
  router.get('/audit', (req, res) => {
    if (!req.session || !req.permissions.includes('audit:read')) {
      return res.status(401).json({ error: 'authentication_required' });
    }
    const db = require('../db').getDb();
    const limit = Math.min(Number.parseInt(req.query.limit || '100', 10), 1000);
    const offset = Number.parseInt(req.query.offset || '0', 10);
    const rows = db.prepare(
      `SELECT * FROM audit_events ORDER BY timestamp DESC LIMIT ? OFFSET ?`
    ).all(limit, offset);
    return res.json({ events: rows, limit, offset });
  });

  router.get('/audit/verify', (req, res) => {
    if (!req.session || !req.permissions.includes('audit:read')) {
      return res.status(401).json({ error: 'authentication_required' });
    }
    const { verifyChain } = require('../audit/audit-logger');
    return res.json(verifyChain());
  });

  // =========================================================================
  // Backup
  // =========================================================================
  router.post('/backup', (req, res) => {
    if (!req.session || !req.permissions.includes('backup:create')) {
      return res.status(401).json({ error: 'authentication_required' });
    }
    backupService.createBackup({ actorId: req.principal.principalId })
      .then((backup) => res.status(201).json(backup))
      .catch((err) => res.status(500).json({ error: err.message }));
  });

  router.post('/backup/verify', (req, res) => {
    if (!req.session || !req.permissions.includes('backup:create')) {
      return res.status(401).json({ error: 'authentication_required' });
    }
    backupService.verifyBackup(req.body.backupId)
      .then((result) => res.json(result))
      .catch((err) => res.status(400).json({ error: err.message }));
  });

  router.post('/backup/restore', (req, res) => {
    if (!req.session || !req.permissions.includes('backup:restore')) {
      return res.status(401).json({ error: 'authentication_required' });
    }
    backupService.restoreBackup({
      backupId: req.body.backupId,
      actorId: req.principal.principalId,
    })
      .then((result) => res.json(result))
      .catch((err) => res.status(500).json({ error: err.message }));
  });

  return router;
};
