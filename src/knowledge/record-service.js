'use strict';

const crypto = require('node:crypto');
const { initDb, getDb } = require('../db');
const storage = require('./storage');
const { log } = require('../audit/audit-logger');
const logger = require('../logger');

function generateRecordId() {
  return `rec_${crypto.randomUUID()}`;
}

function nowIso() {
  return new Date().toISOString();
}

function parseJson(value, fallback) {
  try {
    return value ? JSON.parse(value) : fallback;
  } catch (_e) {
    return fallback;
  }
}

function contentToString(content) {
  return Buffer.isBuffer(content) ? content.toString('utf8') : String(content);
}

/**
 * Create a new knowledge record with canonical content storage.
 * Caller must have already passed authorization for record:create in projectId.
 */
function createRecord(params) {
  const db = getDb();
  const {
    projectId, ownerId, title, recordType, category = 'general', content,
    classification = 'INTERNAL', importance = 'NORMAL', scope = 'PROJECT',
    source = {}, submittedBy = ownerId, accessPolicy = {}, labels = [], tags = [],
    retentionPolicy, expiresAt,
  } = params;

  const project = db.prepare('SELECT * FROM projects WHERE project_id = ? AND archived_at IS NULL').get(projectId);
  if (!project) throw new Error('Project not found');
  if (project.status !== 'active') throw new Error(`Project is ${project.status}`);

  const owner = db.prepare('SELECT * FROM principals WHERE principal_id = ? AND is_active = 1').get(ownerId);
  if (!owner) throw new Error('Owner not found or inactive');

  const recordId = generateRecordId();
  const version = 1;
  const stored = storage.writeContent({ projectId, recordId, version, content });

  const record = {
    recordId,
    projectId,
    title,
    recordType,
    category,
    classification,
    importance,
    scope,
    ownerId,
    lifecycleStatus: scope === 'GLOBAL' ? 'UNDER_REVIEW' : 'CLASSIFICATION_PENDING',
    approvalStatus: 'pending',
    sourceType: source.sourceType || null,
    sourceReference: source.sourceReference || null,
    originatingModel: source.originatingModel || null,
    originatingAgent: source.originatingAgent || null,
    submittedBy,
    createdAt: nowIso(),
    updatedAt: nowIso(),
    verificationStatus: 'UNVERIFIED',
    confidence: source.confidence || null,
    version,
    previousRecordId: null,
    contentPath: stored.contentPath,
    contentHash: stored.contentHash,
    contentSize: stored.contentSize,
    integrityAlgorithm: 'SHA-256',
    tags: JSON.stringify(tags),
    labels: JSON.stringify(labels),
    accessPolicy: JSON.stringify(accessPolicy),
    retentionPolicy,
    expiresAt,
    schemaVersion: '1.0',
    deletedAt: null,
  };

  const insert = db.prepare(
    `INSERT INTO knowledge_records
       (record_id, project_id, title, record_type, category, classification, importance, scope, owner_id,
        lifecycle_status, approval_status, source_type, source_reference, originating_model, originating_agent,
        submitted_by, created_at, updated_at, verification_status, confidence, version, previous_record_id,
        content_path, content_hash, content_size, integrity_algorithm, tags, labels, access_policy,
        retention_policy, expires_at, schema_version, deleted_at)
     VALUES
       (@recordId, @projectId, @title, @recordType, @category, @classification, @importance, @scope, @ownerId,
        @lifecycleStatus, @approvalStatus, @sourceType, @sourceReference, @originatingModel, @originatingAgent,
        @submittedBy, @createdAt, @updatedAt, @verificationStatus, @confidence, @version, @previousRecordId,
        @contentPath, @contentHash, @contentSize, @integrityAlgorithm, @tags, @labels, @accessPolicy,
        @retentionPolicy, @expiresAt, @schemaVersion, NULL)`
  );
  const tx = db.transaction(() => {
    insert.run(record);
    // Seed search index (project-scoped).
    db.prepare(
      'INSERT INTO search_index (record_id, project_id, title, content) VALUES (?, ?, ?, ?)'
    ).run(recordId, projectId, title, contentToString(content));
  });
  tx();

  log({
    actorId: submittedBy,
    principalType: owner.principal_type,
    projectId,
    operation: 'record_create',
    authorizationDecision: 'allowed',
    targetRecordId: recordId,
    details: { title, recordType, category, scope, classification, contentHash: stored.contentHash },
  });
  logger.info('Record created', { recordId, projectId, version });

  return getRecord(recordId, projectId, { actorId: submittedBy, principalType: owner.principal_type, includeContent: false });
}

/**
 * Read a record. Enforces project scope. Verifies content hash (integrity).
 */
function getRecord(recordId, projectId, options = {}) {
  const db = getDb();
  const record = db.prepare(
    `SELECT * FROM knowledge_records WHERE record_id = ? AND project_id = ? AND deleted_at IS NULL`
  ).get(recordId, projectId);
  if (!record) return null;

  record.tags = parseJson(record.tags, []);
  record.labels = parseJson(record.labels, []);
  record.accessPolicy = parseJson(record.accessPolicy, {});
  record.access_policy = record.accessPolicy;

  // CamelCase aliases for snake_case DB columns (callers expect camelCase).
  record.recordId = record.record_id;
  record.projectId = record.project_id;
  record.recordType = record.record_type;
  record.lifecycleStatus = record.lifecycle_status;
  record.approvalStatus = record.approval_status;
  record.sourceType = record.source_type;
  record.sourceReference = record.source_reference;
  record.originatingModel = record.originating_model;
  record.originatingAgent = record.originating_agent;
  record.submittedBy = record.submitted_by;
  record.createdAt = record.created_at;
  record.updatedAt = record.updated_at;
  record.verificationStatus = record.verification_status;
  record.contentHash = record.content_hash;
  record.contentSize = record.content_size;
  record.integrityAlgorithm = record.integrity_algorithm;
  record.retentionPolicy = record.retention_policy;
  record.expiresAt = record.expires_at;
  record.schemaVersion = record.schema_version;
  record.deletedAt = record.deleted_at;
  record.previousRecordId = record.previous_record_id;
  record.contentPath = record.content_path;

  if (options.includeContent !== false) {
    try {
      const buf = storage.readContent({
        projectId, recordId, version: record.version, verifyHash: true,
      });
      record.content = buf.toString('utf8');
    } catch (err) {
      logger.error('Content integrity failure on read', { recordId, projectId, error: err.message });
      throw new Error('Content integrity verification failed');
    }
  }

  if (options.actorId) {
    log({
      actorId: options.actorId,
      principalType: options.principalType || 'unknown',
      projectId,
      operation: 'record_read',
      authorizationDecision: 'allowed',
      targetRecordId: recordId,
      details: { includeContent: options.includeContent !== false },
    });
  }

  return record;
}

function listRecords(projectId, { limit = 50, offset = 0, scope, status, includeDeleted = false } = {}) {
  const db = getDb();
  let sql = `SELECT record_id, project_id, title, record_type, category, classification, importance,
                    scope, owner_id, lifecycle_status, approval_status, version, content_hash,
                    created_at, updated_at, verification_status, tags, labels
             FROM knowledge_records
             WHERE project_id = ?`;
  const params = [projectId];
  if (!includeDeleted) sql += ' AND deleted_at IS NULL';
  if (scope) { sql += ' AND scope = ?'; params.push(scope); }
  if (status) { sql += ' AND lifecycle_status = ?'; params.push(status); }
  sql += ' ORDER BY updated_at DESC LIMIT ? OFFSET ?';
  params.push(limit, offset);
  const rows = db.prepare(sql).all(params);
  return rows.map((r) => ({ ...r, tags: parseJson(r.tags, []), labels: parseJson(r.labels, []) }));
}

function updateRecord(recordId, projectId, updates, actorId, principalType, options = {}) {
  const db = getDb();
  const existing = getRecord(recordId, projectId, { actorId, principalType, includeContent: false });
  if (!existing) throw new Error('Record not found');

  // No silent overwrite of approved records: a new version is required.
  if (existing.approvalStatus === 'approved' && !options.forceNewVersion) {
    throw new Error('Approved records cannot be silently overwritten; create a new version');
  }

  const newVersion = existing.version + 1;
  const content = updates.content;
  const stored = content !== undefined
    ? storage.writeContent({ projectId, recordId, version: newVersion, content })
    : { contentPath: existing.content_path, contentHash: existing.content_hash, contentSize: existing.content_size };

  const sets = ['updated_at = @now', 'version = @newVersion'];
  const params = { recordId, projectId, newVersion, now: nowIso() };
  const scalarFields = ['title', 'record_type', 'category', 'classification', 'importance', 'scope',
    'owner_id', 'verification_status', 'confidence', 'retention_policy', 'expires_at'];
  const jsonFields = ['accessPolicy', 'tags', 'labels'];
  const fieldMap = {
    title: 'title', record_type: 'recordType', category: 'category', classification: 'classification',
    importance: 'importance', scope: 'scope', owner_id: 'ownerId', verification_status: 'verificationStatus',
    confidence: 'confidence', retention_policy: 'retentionPolicy', expires_at: 'expiresAt',
  };
  for (const field of scalarFields) {
    const key = Object.keys(fieldMap).find((k) => fieldMap[k] === field) || field;
    if (updates[key] !== undefined) {
      sets.push(`${field} = @${key}`);
      params[key] = updates[key];
    }
  }
  for (const field of jsonFields) {
    const key = field.charAt(0).toLowerCase() + field.slice(1);
    if (updates[key] !== undefined) {
      sets.push(`${field} = @${key}`);
      params[key] = JSON.stringify(updates[key]);
    }
  }
  if (content !== undefined) {
    sets.push('content_path = @contentPath, content_hash = @contentHash, content_size = @contentSize');
    params.contentPath = stored.contentPath;
    params.contentHash = stored.contentHash;
    params.contentSize = stored.contentSize;
  }
  if (updates.lifecycleStatus !== undefined) {
    sets.push('lifecycle_status = @lifecycleStatus');
    params.lifecycleStatus = updates.lifecycleStatus;
  }
  if (updates.approvalStatus !== undefined) {
    sets.push('approval_status = @approvalStatus');
    params.approvalStatus = updates.approvalStatus;
  }

  const tx = db.transaction(() => {
    // Preserve previous version in history before it is superseded.
    db.prepare(
      `INSERT INTO record_versions
         (version_id, record_id, version_number, content_path, content_hash, content_size,
          created_at, created_by, change_summary)
       VALUES (@vid, @rid, @v, @cp, @ch, @cs, @now, @cb, @summary)`
    ).run({
      vid: `ver_${crypto.randomUUID()}`,
      rid: recordId,
      v: existing.version,
      cp: existing.content_path,
      ch: existing.content_hash,
      cs: existing.content_size,
      now: nowIso(),
      cb: actorId,
      summary: options.changeSummary || `Superseded by version ${newVersion}`,
    });
    db.prepare(
      `UPDATE knowledge_records SET ${sets.join(', ')} WHERE record_id = @recordId AND project_id = @projectId`
    ).run(params);
    // Keep search index in sync.
    db.prepare(
      `UPDATE search_index SET title = ?, content = ? WHERE record_id = ? AND project_id = ?`
    ).run(updates.title !== undefined ? updates.title : existing.title,
      content !== undefined ? contentToString(content) : (existing.content || ''),
      recordId, projectId);
  });
  tx();

  log({
    actorId,
    principalType,
    projectId,
    operation: 'record_update',
    authorizationDecision: 'allowed',
    targetRecordId: recordId,
    details: { previousVersion: existing.version, newVersion, changedFields: Object.keys(updates) },
  });
  logger.info('Record updated', { recordId, projectId, previousVersion: existing.version, newVersion });

  return getRecord(recordId, projectId, { actorId, principalType, includeContent: false });
}

function softDeleteRecord(recordId, projectId, actorId, principalType, reason) {
  const db = getDb();
  const existing = getRecord(recordId, projectId, { actorId, principalType, includeContent: false });
  if (!existing) throw new Error('Record not found');
  if (existing.deleted_at) throw new Error('Record already deleted');

  const result = db.prepare(
    `UPDATE knowledge_records SET deleted_at = @now, updated_at = @now, lifecycle_status = 'REVOKED'
     WHERE record_id = @recordId AND project_id = @projectId`
  ).run({ now: nowIso(), recordId, projectId });
  if (result.changes === 0) throw new Error('Record not found');

  // Remove from search index immediately (no stale snippets).
  db.prepare('DELETE FROM search_index WHERE record_id = ? AND project_id = ?').run(recordId, projectId);

  log({
    actorId,
    principalType,
    projectId,
    operation: 'record_delete',
    authorizationDecision: 'allowed',
    targetRecordId: recordId,
    details: { reason },
  });
  logger.info('Record soft-deleted', { recordId, projectId });

  return { recordId, deletedAt: nowIso() };
}

module.exports = {
  generateRecordId,
  createRecord,
  getRecord,
  listRecords,
  updateRecord,
  softDeleteRecord,
};
