'use strict';

const crypto = require('node:crypto');
const { initDb, getDb } = require('../db');
const { log } = require('../audit/audit-logger');
const logger = require('../logger');

function generateProjectId() {
  return `proj_${crypto.randomUUID()}`;
}

function validateProjectStatus(status) {
  const valid = new Set(['active', 'archived', 'disabled']);
  if (!valid.has(status)) throw new Error(`Invalid project status: ${status}`);
}

function createProject({ name, description, ownerId, classification = 'INTERNAL', retentionPolicy = '90 days', accessPolicy }) {
  const db = getDb();
  const owner = db.prepare('SELECT * FROM principals WHERE principal_id = ? AND is_active = 1').get(ownerId);
  if (!owner) throw new Error('Owner not found or inactive');

  const projectId = generateProjectId();
  const now = new Date().toISOString();
  const policy = accessPolicy
    ? JSON.stringify(accessPolicy)
    : JSON.stringify({ read: [ownerId], write: [ownerId], approve: [ownerId], share: [ownerId], publish_global: [ownerId] });

  const insert = db.prepare(
    `INSERT INTO projects
       (project_id, name, description, status, owner_id, access_policy, classification, retention_policy, created_at, updated_at)
     VALUES (@projectId, @name, @description, 'active', @ownerId, @accessPolicy, @classification, @retentionPolicy, @now, @now)`
  );
  const tx = db.transaction(() => {
    insert.run({ projectId, name, description: description || null, ownerId, accessPolicy: policy, classification, retentionPolicy, now });
    // Owner is automatically project_admin of their own project.
    db.prepare(
      `INSERT INTO project_members (project_id, principal_id, role, granted_by)
       VALUES (@projectId, @principalId, 'project_admin', @addedBy)`
    ).run({ projectId, principalId: ownerId, addedBy: ownerId });
  });
  tx();

  log({
    actorId: ownerId,
    principalType: owner.principal_type,
    projectId,
    operation: 'project_create',
    authorizationDecision: 'allowed',
    details: { name, classification },
  });
  logger.info('Project created', { projectId, name, ownerId });

  return getProject(projectId);
}

function getProject(projectId) {
  const db = getDb();
  return db.prepare('SELECT * FROM projects WHERE project_id = ?').get(projectId);
}

function listProjects({ status, ownerId } = {}) {
  const db = getDb();
  let sql = 'SELECT * FROM projects';
  const params = [];
  const clauses = [];
  if (status) { clauses.push('status = ?'); params.push(status); }
  if (ownerId) { clauses.push('owner_id = ?'); params.push(ownerId); }
  if (clauses.length) sql += ' WHERE ' + clauses.join(' AND ');
  sql += ' ORDER BY created_at DESC';
  return db.prepare(sql).all(params);
}

function listProjectsForPrincipal(principalId) {
  const db = getDb();
  const principal = db.prepare('SELECT principal_type FROM principals WHERE principal_id = ?').get(principalId);
  if (!principal) throw new Error('Principal not found');
  if (principal.principal_type === 'owner') {
    return listProjects();
  }
  const rows = db.prepare(
    `SELECT p.* FROM projects p
     JOIN project_members pm ON pm.project_id = p.project_id
     WHERE pm.principal_id = ? AND pm.revoked_at IS NULL
       AND (pm.expires_at IS NULL OR pm.expires_at > datetime('\'now\''))
       AND p.status = 'active'
     ORDER BY p.created_at DESC`
  ).all(principalId);
  return rows;
}

function updateProject(projectId, updates, actorId) {
  const db = getDb();
  const project = getProject(projectId);
  if (!project) throw new Error('Project not found');

  const allowedFields = ['name', 'description', 'status', 'classification', 'retention_policy', 'access_policy'];
  const sets = [];
  const params = {};
  for (const field of allowedFields) {
    if (updates[field] !== undefined) {
      sets.push(`${field} = @${field}`);
      params[field] = typeof updates[field] === 'object' ? JSON.stringify(updates[field]) : updates[field];
    }
  }
  if (sets.length === 0) throw new Error('No fields to update');
  if (updates.status) validateProjectStatus(updates.status);
  params.projectId = projectId;
  params.now = new Date().toISOString();
  sets.push('updated_at = @now');

  const sql = `UPDATE projects SET ${sets.join(', ')} WHERE project_id = @projectId`;
  const result = db.prepare(sql).run(params);
  if (result.changes === 0) throw new Error('Project not found');

  // Disabling a project invalidates all its active sessions (immediate revocation).
  if (updates.status === 'disabled') {
    const sessionService = require('../auth/session-service');
    sessionService.revokeSessionsForProject(projectId, actorId, 'project disabled');
  }

  log({
    actorId,
    principalType: 'system',
    projectId,
    operation: 'project_update',
    authorizationDecision: 'allowed',
    details: updates,
  });
  logger.info('Project updated', { projectId, updates });

  return getProject(projectId);
}

function archiveProject(projectId, actorId) {
  return updateProject(projectId, { status: 'archived', archivedAt: new Date().toISOString() }, actorId);
}

function addMember({ projectId, principalId, role, addedBy, expiresAt } = {}) {
  const db = getDb();
  const project = getProject(projectId);
  if (!project) throw new Error('Project not found');
  const principal = db.prepare('SELECT * FROM principals WHERE principal_id = ? AND is_active = 1').get(principalId);
  if (!principal) throw new Error('Principal not found or inactive');

  const upsert = db.prepare(
    `INSERT INTO project_members (project_id, principal_id, role, granted_by, expires_at, revoked_at)
     VALUES (@projectId, @principalId, @role, @addedBy, @expiresAt, NULL)
     ON CONFLICT(project_id, principal_id) DO UPDATE SET
       role = excluded.role,
       granted_by = excluded.granted_by,
       granted_at = @now,
       expires_at = excluded.expires_at,
       revoked_at = NULL`
  );
  upsert.run({ projectId, principalId, role, addedBy, expiresAt: expiresAt || null, now: new Date().toISOString() });

  log({
    actorId: addedBy,
    principalType: 'system',
    projectId,
    operation: 'member_add',
    authorizationDecision: 'allowed',
    details: { principalId, role },
  });
  logger.info('Member added', { projectId, principalId, role });

  return getProject(projectId);
}


function removeMember(projectId, principalId, revokedBy) {
  const db = getDb();
  const result = db.prepare(
    `UPDATE project_members SET revoked_at = datetime('\'now\'') WHERE project_id = ? AND principal_id = ? AND revoked_at IS NULL`
  ).run(projectId, principalId);
  if (result.changes === 0) throw new Error('Membership not found');
  log({
    actorId: revokedBy,
    principalType: 'system',
    projectId,
    operation: 'project_member_remove',
    authorizationDecision: 'allowed',
    details: { principalId },
  });
  return true;
}

function getProjectMember(projectId, principalId) {
  const db = getDb();
  return db.prepare(
    'SELECT * FROM project_members WHERE project_id = ? AND principal_id = ?'
  ).get(projectId, principalId);
}

function listMembers(projectId) {
  const db = getDb();
  return db.prepare(
    `SELECT pm.*, pr.auth_identifier, pr.principal_type
     FROM project_members pm
     JOIN principals pr ON pr.principal_id = pm.principal_id
     WHERE pm.project_id = ?
     ORDER BY pm.granted_at DESC`
  ).all(projectId);
}

module.exports = {
  generateProjectId,
  createProject,
  getProject,
  listProjects,
  listProjectsForPrincipal,
  updateProject,
  archiveProject,
  addMember,
  removeMember,
  getProjectMember,
  listMembers,
};
