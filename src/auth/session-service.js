'use strict';

const crypto = require('node:crypto');
const {
  generateSessionToken,
  hashSessionTokenWithSalt,
  constantTimeEqual,
} = require('../crypto');
const { initDb, getDb } = require('../db');
const { log } = require('../audit/audit-logger');
const principalService = require('./principal-service');
const projectService = require('../project/project-service');
const logger = require('../logger');

function nowIso() {
  return new Date().toISOString();
}

function generateSessionId() {
  return `sess_${crypto.randomUUID()}`;
}

/**
 * Create a session for a principal. A project context is optional at login;
 * a session without a project cannot perform data operations (fail-closed).
 * The raw token is returned ONCE to the caller; only hash+salt are stored.
 */
function createSession({ principalId, projectId, permissions = [], ttlMs }) {
  const db = getDb();
  const principal = principalService.getPrincipal(principalId);
  if (!principal || !principal.is_active) {
    throw new Error('Principal not found or inactive');
  }

  let project = null;
  if (projectId) {
    const proj = projectService.getProject(projectId);
    if (!proj) {
      throw new Error('Project not found');
    }
    if (proj.status !== 'active') {
      throw new Error(`Project is ${proj.status}`);
    }
    project = proj;
  }

  const sessionId = generateSessionId();
  const token = generateSessionToken();
  const { hash: tokenHash, salt: tokenSalt } = hashSessionTokenWithSalt(token);
  const nowDate = new Date();
  const now = nowDate.toISOString();
  const ttl = ttlMs ?? 1000 * 60 * 60 * 8;
  const expiresAt = new Date(nowDate.getTime() + ttl).toISOString();

  const insert = db.prepare(
    `INSERT INTO sessions
       (session_id, principal_id, project_id, session_token_hash, session_token_salt,
        expires_at, last_accessed_at, is_active, permissions)
     VALUES (@sessionId, @principalId, @projectId, @tokenHash, @tokenSalt,
             @expiresAt, @lastAccessedAt, 1, @permissions)`
  );
  const tx = db.transaction(() => {
    insert.run({
      sessionId,
      principalId,
      projectId: projectId || null,
      tokenHash,
      tokenSalt,
      expiresAt,
      lastAccessedAt: now,
      permissions: JSON.stringify(permissions),
    });
  });
  tx();

  log({
    actorId: principalId,
    principalType: principal.principal_type,
    projectId: projectId || null,
    operation: 'session_create',
    authorizationDecision: 'allowed',
    details: { sessionId, permissions },
  });
  logger.info('Session created', { sessionId, principalId, projectId });

  return {
    sessionId,
    sessionToken: token, // only time the plaintext exists
    expiresAt,
    principal: principalService.omitSecrets(principal),
    project,
    permissions,
  };
}

function validateSessionToken(sessionId, presentedToken) {
  const db = getDb();
  const session = db.prepare('SELECT * FROM sessions WHERE session_id = ?').get(sessionId);
  if (!session) {
    log({
      actorId: 'unknown',
      principalType: 'unknown',
      projectId: null,
      operation: 'session_validate',
      authorizationDecision: 'denied',
      reason: 'session not found',
    });
    return { ok: false, reason: 'session not found' };
  }

  if (!session.is_active || session.revoked_at) {
    log({
      actorId: session.principal_id,
      principalType: 'unknown',
      projectId: session.project_id,
      operation: 'session_validate',
      authorizationDecision: 'denied',
      reason: 'session inactive or revoked',
    });
    return { ok: false, reason: 'session inactive or revoked' };
  }

  const now = new Date();
  if (new Date(session.expires_at) <= now) {
    db.prepare(
      'UPDATE sessions SET is_active = 0, revoked_at = @now WHERE session_id = @id'
    ).run({ now: nowIso(), id: sessionId });
    return { ok: false, reason: 'session expired' };
  }

  // Constant-time comparison of SHA-256(token + salt) against stored hash.
  const presentedHash = crypto
    .createHash('sha256')
    .update(presentedToken)
    .update(session.session_token_salt)
    .digest('hex');
  if (!constantTimeEqual(presentedHash, session.session_token_hash)) {
    log({
      actorId: session.principal_id,
      principalType: 'unknown',
      projectId: session.project_id,
      operation: 'session_validate',
      authorizationDecision: 'denied',
      reason: 'invalid token',
    });
    return { ok: false, reason: 'invalid token' };
  }

  // Max idle enforcement.
  if (
    session.last_accessed_at &&
    now - new Date(session.last_accessed_at) >
      parseInt(process.env.ALEXANDRIA_SESSION_MAX_IDLE_MS || '1800000', 10)
  ) {
    db.prepare(
      'UPDATE sessions SET is_active = 0, revoked_at = @now WHERE session_id = @id'
    ).run({ now: nowIso(), id: sessionId });
    return { ok: false, reason: 'session idle timeout' };
  }

  const ts = nowIso();
  db.prepare(
    'UPDATE sessions SET last_accessed_at = @ts WHERE session_id = @id'
  ).run({ ts, id: sessionId });

  const principal = principalService.getPrincipal(session.principal_id);
  let project = null;
  if (session.project_id) {
    project = projectService.getProject(session.project_id);
    if (!project || project.status !== 'active') {
      return { ok: false, reason: 'project inactive or disabled' };
    }
  }

  const permissions = JSON.parse(session.permissions || '[]');

  log({
    actorId: session.principal_id,
    principalType: principal ? principal.principal_type : 'unknown',
    projectId: session.project_id,
    operation: 'session_validate',
    authorizationDecision: 'allowed',
    details: { sessionId },
  });

  return {
    ok: true,
    sessionId,
    principalId: session.principal_id,
    principalType: principal ? principal.principal_type : null,
    projectId: session.project_id,
    project,
    permissions,
    expiresAt: session.expires_at,
  };
}

/**
 * Restore a session (cookie presented on return visits). Revalidates
 * principal, project status, and current permissions (fail-closed).
 * A restored session never retains revoked or expired permissions.
 */
function restoreSession(sessionId) {
  const db = getDb();
  const session = db.prepare('SELECT * FROM sessions WHERE session_id = ?').get(sessionId);
  if (!session) {
    return { ok: false, reason: 'session not found' };
  }
  if (!session.is_active || session.revoked_at) {
    return { ok: false, reason: 'session inactive or revoked' };
  }
  if (new Date(session.expires_at) <= new Date()) {
    db.prepare(
      'UPDATE sessions SET is_active = 0, revoked_at = @now WHERE session_id = @id'
    ).run({ now: nowIso(), id: sessionId });
    return { ok: false, reason: 'session expired' };
  }

  const principal = principalService.getPrincipal(session.principal_id);
  if (!principal || !principal.is_active) {
    return { ok: false, reason: 'principal inactive' };
  }

  let project = null;
  if (session.project_id) {
    project = projectService.getProject(session.project_id);
    if (!project || project.status !== 'active') {
      return { ok: false, reason: 'project inactive or disabled' };
    }
  }

  // Recompute current effective permissions (authorization engine is source of truth).
  let currentPermissions = [];
  if (session.project_id) {
    const { effectivePermissions } = require('./authorization');
    currentPermissions = effectivePermissions(session.principal_id, session.project_id);
  }

  const ts = nowIso();
  db.prepare(
    'UPDATE sessions SET last_accessed_at = @ts, permissions = @perms WHERE session_id = @id'
  ).run({ ts, perms: JSON.stringify(currentPermissions), id: sessionId });

  log({
    actorId: session.principal_id,
    principalType: principal.principal_type,
    projectId: session.project_id,
    operation: 'session_restore',
    authorizationDecision: 'allowed',
    details: { sessionId, permissions: currentPermissions },
  });

  return {
    ok: true,
    sessionId,
    principalId: session.principal_id,
    principalType: principal.principal_type,
    projectId: session.project_id,
    project,
    permissions: currentPermissions,
    expiresAt: session.expires_at,
  };
}

function revokeSession(sessionId, revokedBy, reason) {
  const db = getDb();
  const session = db.prepare('SELECT * FROM sessions WHERE session_id = ?').get(sessionId);
  if (!session) return false;
  db.prepare(
    'UPDATE sessions SET is_active = 0, revoked_at = @now, revoked_by = @by WHERE session_id = @id'
  ).run({ now: nowIso(), by: revokedBy, id: sessionId });
  log({
    actorId: revokedBy,
    principalType: 'system',
    projectId: session.project_id,
    operation: 'session_revoke',
    authorizationDecision: 'allowed',
    details: { sessionId, principalId: session.principal_id, reason },
  });
  logger.info('Session revoked', { sessionId, principalId: session.principal_id });
  return true;
}

function revokeSessionsForPrincipal(principalId, revokedBy, reason) {
  const db = getDb();
  const sessions = db
    .prepare('SELECT session_id FROM sessions WHERE principal_id = ? AND is_active = 1')
    .all(principalId);
  for (const s of sessions) revokeSession(s.session_id, revokedBy, reason);
  return sessions.length;
}

function revokeSessionsForProject(projectId, revokedBy, reason) {
  const db = getDb();
  const sessions = db
    .prepare('SELECT session_id FROM sessions WHERE project_id = ? AND is_active = 1')
    .all(projectId);
  for (const s of sessions) revokeSession(s.session_id, revokedBy, reason);
  return sessions.length;
}

function deleteSession(sessionId) {
  const db = getDb();
  db.prepare('DELETE FROM sessions WHERE session_id = ?').run(sessionId);
}

/**
 * Find and validate a session by token alone (without session ID).
 * Used by integrations that only have the token.
 */
function resolveSessionFromToken(token) {
  const db = getDb();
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
        return validateSessionToken(session.session_id, token);
      }
    } catch (_err) {
      continue;
    }
  }
  return { ok: false, reason: 'session not found' };
}

module.exports = {
  createSession,
  validateSessionToken,
  restoreSession,
  revokeSession,
  revokeSessionsForPrincipal,
  revokeSessionsForProject,
  deleteSession,
  generateSessionId,
  resolveSessionFromToken,
};
