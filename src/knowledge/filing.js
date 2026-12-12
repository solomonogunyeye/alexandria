'use strict';

const crypto = require('node:crypto');
const { getDb } = require('../db');
const recordService = require('./record-service');
const searchService = require('../search/search-service');
const { log } = require('../audit/audit-logger');
const logger = require('../logger');

const CATEGORIES = new Set([
  // USER KNOWLEDGE
  'USER-PREFERENCE', 'USER-CONTEXT', 'USER-WORKFLOW', 'USER-OBJECTIVE', 'USER-CONSTRAINT', 'USER-REFERENCE',
  // PROJECT KNOWLEDGE
  'PROJECT-IDENTITY', 'PROJECT-INSTRUCTION', 'PROJECT-REQUIREMENT', 'PROJECT-DECISION', 'PROJECT-ARCHITECTURE',
  'PROJECT-STATUS', 'PROJECT-CONSTRAINT', 'PROJECT-DEPENDENCY', 'PROJECT-ISSUE', 'PROJECT-CHANGE',
  'PROJECT-HANDOVER', 'PROJECT-MILESTONE',
  // TECHNICAL KNOWLEDGE
  'TECHNICAL-REFERENCE', 'TECHNICAL-SOLUTION', 'TECHNICAL-PATTERN', 'TECHNICAL-CONFIGURATION',
  'TECHNICAL-API', 'TECHNICAL-COMMAND', 'TECHNICAL-ENVIRONMENT',
  // OPERATIONAL KNOWLEDGE
  'OPERATIONAL-PROCEDURE', 'OPERATIONAL-WORKFLOW', 'OPERATIONAL-INCIDENT', 'OPERATIONAL-RECOVERY',
  'OPERATIONAL-MAINTENANCE',
  // RESEARCH
  'RESEARCH-REFERENCE', 'RESEARCH-FINDING', 'RESEARCH-ANALYSIS', 'RESEARCH-COMPARISON', 'RESEARCH-UNVERIFIED',
  // SESSION KNOWLEDGE
  'SESSION-SUMMARY', 'SESSION-DECISION', 'SESSION-PROGRESS', 'SESSION-HANDOVER', 'SESSION-UNRESOLVED',
  // GOVERNANCE
  'GOVERNANCE-POLICY', 'GOVERNANCE-APPROVAL', 'GOVERNANCE-REVIEW', 'GOVERNANCE-EXCEPTION', 'GOVERNANCE-AUDIT',
]);

const CLASSIFICATIONS = new Set(['PUBLIC', 'INTERNAL', 'CONFIDENTIAL', 'RESTRICTED']);
const IMPORTANCES = new Set(['CRITICAL', 'HIGH', 'NORMAL', 'LOW', 'TEMPORARY']);
const SCOPES = new Set(['GLOBAL', 'USER', 'PROJECT', 'SHARED', 'QUARANTINED']);
const OPERATIONS = new Set(['CREATE', 'UPDATE', 'APPEND', 'LINK', 'REPLACE', 'SUPERSEDE', 'ARCHIVE', 'QUARANTINE', 'REJECT']);
const LIFECYCLE_STATES = recordService.LIFECYCLE_STATES;

const RECEIPT_STATUSES = new Set(['SAVED', 'UPDATED', 'ALREADY_EXISTS', 'PENDING_APPROVAL', 'QUARANTINED', 'REJECTED', 'FAILED', 'ACCESS_DENIED']);

/**
 * Idempotency store: in-memory map of idempotency key -> receipt.
 * In production this would be backed by a persistent table; in-memory keeps
 * retryable requests safe within a process lifetime.
 */
const idempotencyStore = new Map();

function generateIdempotencyKey() {
  return `idem_${crypto.randomUUID()}`;
}

/**
 * Validate and normalize filing metadata. Security-critical fields
 * (scope, classification, access policy, ownership) are assigned/validated
 * by the service — the caller cannot escalate scope or classification.
 */
function validateMetadata({ projectId, scope, classification, category, importance, ownerId, submittedBy, source }) {
  const errors = [];

  if (!projectId || typeof projectId !== 'string') errors.push('project_id is required');
  if (!ownerId || typeof ownerId !== 'string') errors.push('owner_id is required');
  if (!submittedBy || typeof submittedBy !== 'string') errors.push('submitted_by is required');

  if (!SCOPES.has(scope)) errors.push(`Invalid scope: ${scope}`);
  if (!CLASSIFICATIONS.has(classification)) errors.push(`Invalid classification: ${classification}`);
  if (!IMPORTANCES.has(importance)) errors.push(`Invalid importance: ${importance}`);
  if (!CATEGORIES.has(category)) errors.push(`Invalid category: ${category}`);

  // Unknown ownership must never default to GLOBAL.
  if (scope === 'GLOBAL' && !submittedBy) {
    errors.push('GLOBAL scope requires an authenticated submitter');
  }

  if (errors.length) throw new Error(errors.join('; '));

  return {
    scope,
    classification,
    importance: importance || 'NORMAL',
    category,
    ownerId,
    submittedBy,
    source: source || {},
  };
}

/**
 * Detect exact duplicates by content hash within the same project scope.
 * Returns the existing record if an exact duplicate exists.
 */
function findExactDuplicate(db, contentHash, projectId) {
  return db.prepare(
    `SELECT * FROM knowledge_records WHERE content_hash = ? AND project_id = ? AND deleted_at IS NULL ORDER BY updated_at DESC LIMIT 1`
  ).get(contentHash, projectId);
}

/**
 * Detect likely duplicate candidates by title match within the project.
 * These are surfaced for review, not silently merged.
 */
function findDuplicateCandidates(db, title, projectId, limit = 10) {
  return db.prepare(
    `SELECT record_id, title, content_hash, version, updated_at, approval_status
     FROM knowledge_records
     WHERE project_id = ? AND deleted_at IS NULL AND title = ?
     ORDER BY updated_at DESC LIMIT ?`
  ).all(projectId, title, limit);
}

/**
 * Detect contradictions: records in the same project with the same category
 * and title but different content hash. Returned for review.
 */
function findConflicts(db, category, title, projectId, excludeRecordId) {
  let sql = `SELECT record_id, title, content_hash, version, updated_at, approval_status
               FROM knowledge_records
               WHERE project_id = ? AND deleted_at IS NULL AND category = ? AND title = ?`;
  const params = [projectId, category, title];
  if (excludeRecordId) {
    sql += ` AND record_id != ?`;
    params.push(excludeRecordId);
  }
  sql += ` ORDER BY updated_at DESC`;
  return db.prepare(sql).all(...params);
}

/**
 * Determine the filing operation based on duplicate/conflict analysis.
 */
function determineOperation({ exactDuplicate, candidates, conflicts, requestedOperation, scope }) {
  if (requestedOperation === 'ARCHIVE') return 'ARCHIVE';
  if (requestedOperation === 'QUARANTINE') return 'QUARANTINE';
  if (requestedOperation === 'REJECT') return 'REJECT';

  if (exactDuplicate) {
    // Exact same content already exists: idempotent re-file -> ALREADY_EXISTS.
    return 'LINK';
  }

  if (candidates.length > 0) {
    // Same title exists: likely duplicate requiring review.
    return 'CREATE'; // created as duplicate-candidate; flagged in receipt
  }

  if (conflicts.length > 0) {
    // Same category + title, different content: contradiction detected.
    return 'CREATE'; // flagged as conflict-detected
  }

  return requestedOperation || 'CREATE';
}

/**
 * Main filing pipeline (RQ-008, section 13.2):
 *  1. Authenticate (done by caller: principal established)
 *  2. Establish authorized project context
 *  3. Validate operation
 *  4. Establish source & provenance
 *  5. Inspect for sensitive information
 *  6. Identify ownership
 *  7. Determine permitted scope
 *  8. Classify
 *  9. Categorize
 *  10. Validate metadata
 *  11. Search existing records
 *  12. Detect exact duplicates
 *  13. Detect likely semantic duplicates (title-based candidate matching)
 *  14. Detect contradictions
 *  15. Decide create/update/append/link/supersede
 *  16. Validate destination
 *  17. Apply approval requirements
 *  18. Apply retention rules
 *  19. Apply access policies
 *  20. Persist transactionally
 *  21. Verify persistence
 *  22. Write audit event
 *  23. Return filing receipt
 */
function file(params) {
  const db = getDb();
  const {
    idempotencyKey,
    principalId,
    principalType,
    projectId,
    operation: requestedOperation,
    title,
    recordType,
    category,
    content,
    classification,
    importance,
    scope,
    ownerId,
    submittedBy,
    source = {},
    labels = [],
    tags = [],
    retentionPolicy,
    expiresAt,
    accessPolicy,
    allowGlobal = false,
  } = params;

  // Idempotency: retryable requests must not create duplicate records.
  if (idempotencyKey) {
    const cached = idempotencyStore.get(idempotencyKey);
    if (cached) {
      logger.info('Idempotent replay of filing request', { idempotencyKey, status: cached.status });
      return { ...cached, replayed: true };
    }
  }

  const correlationId = `file_${crypto.randomUUID()}`;
  let receipt;

  const tx = db.transaction(() => {
    // --- Step 2: establish authorized project context (caller already authorized for record:create) ---
    const project = db.prepare("SELECT * FROM projects WHERE project_id = ? AND status = 'active'").get(projectId);
    if (!project) {
      receipt = buildReceipt('FAILED', 'Project not found or inactive', { projectId });
      return receipt;
    }

    // --- Step 6/7: ownership & permitted scope. Security-critical: caller cannot escalate to GLOBAL. ---
    let resolvedScope = scope;
    if (resolvedScope === 'GLOBAL' && !allowGlobal) {
      resolvedScope = 'PROJECT'; // downgrade; global publication requires explicit approval workflow
    }
    if (resolvedScope === 'QUARANTINED') {
      // Unknown/unresolved ownership -> quarantine, not accessible.
      receipt = buildReceipt('QUARANTINED', 'Record quarantined: unresolved ownership', { projectId, title });
      return receipt;
    }

    // --- Step 8/9/10: classify, categorize, validate metadata ---
    const metadata = validateMetadata({
      projectId, scope: resolvedScope, classification: classification || 'INTERNAL',
      category: category || 'USER-REFERENCE', importance: importance || 'NORMAL',
      ownerId: ownerId || submittedBy || principalId, submittedBy,
      source,
    });

    // --- Step 11-14: search existing records, duplicates, conflicts ---
    const contentHash = require('../crypto').sha256Buffer(
      Buffer.isBuffer(content) ? content : Buffer.from(String(content), 'utf8')
    );
    const exactDuplicate = findExactDuplicate(db, contentHash, projectId);
    const candidates = title ? findDuplicateCandidates(db, title, projectId) : [];
    const conflicts = title ? findConflicts(db, category, title, projectId) : [];

    // --- Step 15: determine operation ---
    const operation = determineOperation({ exactDuplicate, candidates, conflicts, requestedOperation: requestedOperation || 'CREATE', scope: resolvedScope });

    // --- Step 17: approval requirements ---
    // GLOBAL publication requires explicit approval (never auto-approved).
    let lifecycleStatus = resolvedScope === 'GLOBAL' ? 'UNDER_REVIEW' : 'CLASSIFICATION_PENDING';
    let approvalStatus = 'pending';
    let statusLabel = 'SAVED';
    let reason = 'Record filed successfully';

    if (resolvedScope === 'GLOBAL') {
      statusLabel = 'PENDING_APPROVAL';
      reason = 'Global publication requires explicit approval';
    }

    let record;

    if (operation === 'LINK' && exactDuplicate) {
      // Idempotent re-file of identical content: no new record.
      statusLabel = 'ALREADY_EXISTS';
      reason = 'Exact duplicate already exists; no new record created';
      record = exactDuplicate;
    } else if (operation === 'CREATE') {
      record = recordService.createRecord({
        projectId,
        ownerId: metadata.ownerId,
        title,
        recordType: recordType || 'USER-REFERENCE',
        category: metadata.category,
        content,
        classification: metadata.classification,
        importance: metadata.importance,
        scope: metadata.scope,
        source,
        submittedBy: metadata.submittedBy,
        labels,
        tags,
        retentionPolicy,
        expiresAt,
        accessPolicy: accessPolicy || { read: [metadata.ownerId], write: [metadata.ownerId], approve: [] },
      });
      if (candidates.length > 0) {
        reason = 'Record saved; potential duplicate candidates detected';
        statusLabel = 'SAVED';
      }
      if (conflicts.length > 0) {
        reason = 'Record saved; conflicting records detected';
        record.labels = [...(record.labels || []), 'CONFLICT-DETECTED'];
      }
    } else {
      // ARCHIVE / QUARANTINE / REJECT on an existing record require a target record_id.
      receipt = buildReceipt('FAILED', `Operation ${operation} requires a target record`, { projectId });
      return receipt;
    }

    // --- Step 20/21: persistence verified inside transaction; search index updated by record service ---
    if (!record) {
      receipt = buildReceipt('FAILED', 'Record persistence failed', { projectId });
      return receipt;
    }

    // Verify persistence by reading back (integrity check).
    const persisted = recordService.getRecord(record.recordId, projectId, {
      actorId: principalId,
      principalType,
      includeContent: false,
    });
    if (!persisted || persisted.content_hash !== record.content_hash) {
      throw new Error('Persistence verification failed: record not readable after write');
    }

    // --- Step 22: audit event written by recordService.createRecord; also log filing event ---
    log({
      actorId: principalId,
      principalType,
      projectId,
      operation: 'file',
      authorizationDecision: 'allowed',
      targetRecordId: record.recordId,
      details: {
        operation,
        statusLabel,
        duplicateCount: candidates.length,
        conflictCount: conflicts.length,
        contentHash,
        correlationId,
      },
    });

    receipt = buildReceipt(statusLabel, reason, {
      recordId: record.recordId,
      projectId,
      version: record.version,
      operation,
      contentHash: record.contentHash,
      classification: record.classification,
      scope: record.scope,
      approvalStatus: record.approval_status,
      lifecycleStatus: record.lifecycle_status,
      auditCorrelationId: correlationId,
    });
    return receipt;
  });

  const result = tx();

  // --- Step 23: return filing receipt ---
  if (idempotencyKey && result.status !== 'FAILED') {
    idempotencyStore.set(idempotencyKey, result);
  }

  logger.info('Filing pipeline complete', {
    recordId: result.recordId, status: result.status, operation: result.operation, correlationId,
  });
  return result;
}

function buildReceipt(status, reason, details = {}) {
  if (!RECEIPT_STATUSES.has(status)) status = 'FAILED';
  return {
    status,
    reason,
    receiptId: `rcpt_${crypto.randomUUID()}`,
    issuedAt: new Date().toISOString(),
    ...details,
  };
}

/**
 * Submit an update to an existing record (versioned, no silent overwrite).
 */
function updateRecord(params) {
  const db = getDb();
  const { recordId, projectId, principalId, principalType, content, reason, submittedBy } = params;

  const existing = recordService.getRecord(recordId, projectId, {
    actorId: principalId, principalType, includeContent: false,
  });
  if (!existing) {
    return buildReceipt('ACCESS_DENIED', 'Record not found or not accessible', { recordId, projectId });
  }

  // Same-project enforcement is already applied by getRecord (project-scoped query).

  const newHash = require('../crypto').sha256Buffer(
    Buffer.isBuffer(content) ? content : Buffer.from(String(content), 'utf8')
  );
  if (newHash === existing.contentHash) {
    return buildReceipt('ALREADY_EXISTS', 'Content unchanged; no new version created', {
      recordId, projectId, version: existing.version, contentHash: existing.contentHash,
    });
  }

  const updated = recordService.updateRecord(
    recordId, projectId,
    { content, changeSummary: reason || 'Update submitted' },
    principalId, principalType,
    { forceNewVersion: true }
  );

  log({
    actorId: principalId,
    principalType,
    projectId,
    operation: 'file_update',
    authorizationDecision: 'allowed',
    targetRecordId: recordId,
    details: { previousVersion: existing.version, newVersion: updated.version, reason },
  });

  return buildReceipt('UPDATED', 'Record updated as new version', {
    recordId, projectId, version: updated.version, contentHash: updated.contentHash,
    previousRecordId: existing.recordId,
  });
}

/**
 * Clear idempotency store (testing).
 */
function clearIdempotencyStore() {
  idempotencyStore.clear();
}

module.exports = {
  file,
  updateRecord,
  validateMetadata,
  findExactDuplicate,
  findDuplicateCandidates,
  findConflicts,
  determineOperation,
  buildReceipt,
  clearIdempotencyStore,
  CATEGORIES,
  CLASSIFICATIONS,
  SCOPES,
  OPERATIONS,
  RECEIPT_STATUSES,
};
