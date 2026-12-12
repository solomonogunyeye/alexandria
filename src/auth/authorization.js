'use strict';

const { initDb, getDb } = require('../db');
const { log } = require('../audit/audit-logger');
const sessionService = require('./session-service');
const logger = require('../logger');

function nowIso() {
  return new Date().toISOString();
}

// Role → base permissions within a project.
const ROLE_PERMISSIONS = {
  project_admin: [
    'project:read', 'project:write', 'record:read', 'record:create', 'record:update',
    'record:delete', 'record:approve', 'record:revoke', 'record:share', 'record:publish_global',
    'session:manage', 'audit:read',
  ],
  project_contributor: [
    'project:read', 'record:read', 'record:create', 'record:update',
    'session:manage_own',
  ],
  read_only_user: ['project:read', 'record:read', 'session:manage_own'],
};

// Global principal-level permissions (owner).
const OWNER_PERMISSIONS = [
  'project:read', 'project:write', 'project:manage', 'record:read', 'record:create',
  'record:update', 'record:delete', 'record:approve', 'record:revoke', 'record:share',
  'record:publish_global', 'session:manage', 'audit:read', 'backup:create', 'backup:restore',
  'system:admin', 'principal:manage',
];

const DEFAULT_DENY_REASON = 'authorization denied: no valid authorization';

/**
 * Resolve the effective permissions for a principal within a project.
 * Server-side only: project context is never trusted from the client.
 */
function effectivePermissions(principalId, projectId) {
  const db = getDb();
  const principal = db.prepare('SELECT * FROM principals WHERE principal_id = ?').get(principalId);
  if (!principal || !principal.is_active) return [];

  // Owner/administrator: full access across projects.
  if (principal.principal_type === 'owner') {
    return OWNER_PERMISSIONS.slice();
  }

  const now = nowIso();
  const member = db
    .prepare(
      `SELECT pm.role FROM project_members pm
       WHERE pm.project_id = @projectId AND pm.principal_id = @principalId
         AND pm.revoked_at IS NULL
         AND (pm.expires_at IS NULL OR pm.expires_at > @now)`
    )
    .get({ projectId, principalId, now });

  if (!member) return [];
  return ROLE_PERMISSIONS[member.role] || [];
}

/**
 * Check whether a principal holds a specific permission in a project.
 */
function hasPermission(principalId, projectId, permission) {
  return effectivePermissions(principalId, projectId).includes(permission);
}

/**
 * Central authorization decision. Every protected request passes through here.
 *
 * @param {object} ctx
 * @param {string} ctx.principalId
 * @param {string} ctx.principalType
 * @param {string} ctx.projectId - project context for the request (validated server-side)
 * @param {string} ctx.operation - e.g. 'record:read'
 * @param {object} [ctx.options] - targetRecordId, reason, correlationId, details
 * @returns {object} { allowed, reason, principal, project, permissions }
 */
function authorize(ctx) {
  const db = getDb();
  const { principalId, principalType, projectId, operation, options = {} } = ctx;
  const now = nowIso();

  // Fail-closed: identity must exist and be active.
  const principal = db.prepare('SELECT * FROM principals WHERE principal_id = ?').get(principalId);
  if (!principal || !principal.is_active) {
    logDecision({
      principalId, principalType: principalType || 'unknown', projectId, operation,
      decision: 'denied', reason: 'principal not found or inactive',
      correlationId: options.correlationId, details: options.details,
    });
    return { allowed: false, reason: 'principal not found or inactive' };
  }

  // Fail-closed: project context must exist and be active.
  const project = db.prepare('SELECT * FROM projects WHERE project_id = ?').get(projectId);
  if (!project) {
    logDecision({
      principalId, principalType, projectId, operation,
      decision: 'denied', reason: 'project not found',
      correlationId: options.correlationId, details: options.details,
    });
    return { allowed: false, reason: 'project not found' };
  }
  if (project.status !== 'active') {
    logDecision({
      principalId, principalType, projectId, operation,
      decision: 'denied', reason: `project is ${project.status}`,
      correlationId: options.correlationId, details: options.details,
    });
    return { allowed: false, reason: `project is ${project.status}` };
  }

  // Owner bypasses project-scoped role checks (full administrative access).
  let permissions = [];
  let scopeNote = 'owner';
  if (principal.principal_type === 'owner') {
    permissions = OWNER_PERMISSIONS.slice();
  } else {
    const member = db
      .prepare(
        `SELECT pm.role FROM project_members pm
         WHERE pm.project_id = @projectId AND pm.principal_id = @principalId
           AND pm.revoked_at IS NULL
           AND (pm.expires_at IS NULL OR pm.expires_at > @now)`
      )
      .get({ projectId, principalId, now });
    if (!member) {
      logDecision({
        principalId, principalType, projectId, operation,
        decision: 'denied', reason: 'no project membership',
        correlationId: options.correlationId, details: options.details,
      });
      return { allowed: false, reason: 'no project membership' };
    }
    permissions = ROLE_PERMISSIONS[member.role] || [];
    scopeNote = `role:${member.role}`;
  }

  const allowed = permissions.includes(operation);
  if (!allowed) {
    logDecision({
      principalId, principalType, projectId, operation,
      decision: 'denied', reason: `missing permission: ${operation}`,
      correlationId: options.correlationId, details: { ...options.details, scope: scopeNote },
    });
    return { allowed: false, reason: `missing permission: ${operation}` };
  }

  logDecision({
    principalId, principalType, projectId, operation,
    decision: 'allowed',
    correlationId: options.correlationId,
    details: { ...options.details, scope: scopeNote },
  });

  return {
    allowed: true,
    reason: 'authorized',
    principal: { ...principal, password_hash: undefined, password_salt: undefined },
    project,
    permissions,
  };
}

function logDecision(fields) {
  try {
    log({
      actorId: fields.principalId,
      principalType: fields.principalType,
      projectId: fields.projectId,
      operation: fields.operation,
      authorizationDecision: fields.decision,
      reason: fields.reason,
      correlationId: fields.correlationId,
      details: fields.details,
    });
  } catch (err) {
    logger.error('Failed to write authorization audit event', { error: err.message });
  }
}

/**
 * Evaluate a record-level access request against the record's access policy
 * and the principal's project membership. Returns { allowed, reason, record }.
 * Query scoping (WHERE project_id = ?) must still be applied by the caller.
 */
function authorizeRecordAccess(ctx) {
  const decision = authorize(ctx);
  if (!decision.allowed) return decision;

  const db = getDb();
  const record = db
    .prepare(
      `SELECT * FROM knowledge_records
       WHERE record_id = ? AND project_id = ? AND deleted_at IS NULL`
    )
    .get(ctx.options.targetRecordId, ctx.projectId);

  if (!record) {
    logDecision({
      principalId: ctx.principalId,
      principalType: ctx.principalType,
      projectId: ctx.projectId,
      operation: ctx.operation,
      decision: 'denied',
      reason: 'record not found or not accessible in this project',
      correlationId: ctx.options.correlationId,
      details: ctx.options.details,
    });
    return { allowed: false, reason: 'record not found or not accessible in this project' };
  }

  // QUARANTINED records are accessible to no one except for classification.
  if (record.scope === 'QUARANTINED' && !ctx.options.allowQuarantined) {
    logDecision({
      principalId: ctx.principalId,
      principalType: ctx.principalType,
      projectId: ctx.projectId,
      operation: ctx.operation,
      decision: 'denied',
      reason: 'record is quarantined',
      correlationId: ctx.options.correlationId,
      details: ctx.options.details,
    });
    return { allowed: false, reason: 'record is quarantined' };
  }

  // GLOBAL scope: any authenticated principal may read approved global knowledge.
  if (record.scope === 'GLOBAL') {
    if (record.approval_status !== 'approved') {
      logDecision({
        principalId: ctx.principalId,
        principalType: ctx.principalType,
        projectId: ctx.projectId,
        operation: ctx.operation,
        decision: 'denied',
        reason: 'global record not approved',
        correlationId: ctx.options.correlationId,
        details: ctx.options.details,
      });
      return { allowed: false, reason: 'global record not approved' };
    }
    return {
      allowed: true,
      reason: 'authorized (global)',
      record,
      principal: decision.principal,
      project: decision.project,
    };
  }

  // PROJECT scope: principal's project context must match record.project_id.
  if (record.project_id !== ctx.projectId) {
    // Check for an active cross-project sharing grant.
    const grant = activeSharingGrantFor(ctx, record.record_id);
    if (!grant || !grant.operations.includes(ctx.operation.replace('record:', ''))) {
      logDecision({
        principalId: ctx.principalId,
        principalType: ctx.principalType,
        projectId: ctx.projectId,
        operation: ctx.operation,
        decision: 'denied',
        reason: 'cross-project access not authorized',
        correlationId: ctx.options.correlationId,
        details: ctx.options.details,
      });
      return { allowed: false, reason: 'cross-project access not authorized' };
    }
    logDecision({
      principalId: ctx.principalId,
      principalType: ctx.principalType,
      projectId: ctx.projectId,
      operation: ctx.operation,
      decision: 'allowed',
      reason: 'authorized via cross-project sharing grant',
      correlationId: ctx.options.correlationId,
      details: { ...ctx.options.details, grantId: grant.grant_id },
    });
    return { allowed: true, reason: 'authorized via sharing grant', record, principal: decision.principal, project: decision.project };
  }

  // Same-project: role permission already checked.
  if (!decision.permissions.includes(ctx.operation)) {
    logDecision({
      principalId: ctx.principalId,
      principalType: ctx.principalType,
      projectId: ctx.projectId,
      operation: ctx.operation,
      decision: 'denied',
      reason: `missing record permission: ${ctx.operation}`,
      correlationId: ctx.options.correlationId,
      details: ctx.options.details,
    });
    return { allowed: false, reason: `missing record permission: ${ctx.operation}` };
  }

  return { allowed: true, reason: 'authorized', record, principal: decision.principal, project: decision.project };
}

function activeSharingGrantFor(ctx, recordId) {
  const db = getDb();
  const now = nowIso();
  return db
    .prepare(
      `SELECT sg.* FROM sharing_grants sg
       WHERE sg.record_id = @recordId
         AND sg.grantee_id = @granteeId
         AND sg.revoked_at IS NULL
         AND (sg.expires_at IS NULL OR sg.expires_at > @now)
         AND (sg.max_uses IS NULL OR sg.used_count < sg.max_uses)`
    )
    .get({ recordId, granteeId: ctx.principalId, now });
}

function recordUsage(grantId) {
  const db = getDb();
  db.prepare('UPDATE sharing_grants SET used_count = used_count + 1 WHERE grant_id = ?').run(grantId);
}

function revokeSharingGrant(grantId, revokedBy, reason) {
  const db = getDb();
  const now = nowIso();
  const result = db
    .prepare(
      'UPDATE sharing_grants SET revoked_at = @now, revoked_by = @by WHERE grant_id = @id AND revoked_at IS NULL'
    )
    .run({ now, by: revokedBy, id: grantId });
  if (result.changes > 0) {
    log({
      actorId: revokedBy,
      principalType: 'system',
      projectId: null,
      operation: 'share_revoke',
      authorizationDecision: 'allowed',
      details: { grantId, reason },
    });
  }
  return result.changes > 0;
}

module.exports = {
  effectivePermissions,
  hasPermission,
  authorize,
  authorizeRecordAccess,
  activeSharingGrantFor,
  recordUsage,
  revokeSharingGrant,
  ROLE_PERMISSIONS,
  OWNER_PERMISSIONS,
  DEFAULT_DENY_REASON,
};
