'use strict';

const crypto = require('node:crypto');
const { initDb, getDb } = require('../db');
const logger = require('../logger');

let lastHash = null;
let initialized = false;

function redactDetails(details) {
  if (!details || typeof details !== 'object') return details;
  const out = {};
  for (const [key, value] of Object.entries(details)) {
    const lower = String(key).toLowerCase();
    if (
      lower.includes('password') ||
      lower.includes('token') ||
      lower.includes('secret') ||
      lower.includes('passphrase') ||
      lower.includes('private_key')
    ) {
      out[key] = '[REDACTED]';
    } else if (typeof value === 'string' && value.length > 2000) {
      out[key] = value.slice(0, 2000) + '...[TRUNCATED]';
    } else {
      out[key] = value;
    }
  }
  return out;
}

function computeHashChain(previousHash, event) {
  const payload = [
    previousHash || '',
    event.timestamp,
    event.actor_id || '',
    event.project_id || '',
    event.operation,
    event.target_record_id || '',
    event.authorization_decision,
    event.reason || '',
    event.correlation_id || '',
    JSON.stringify(event.details || {}),
  ].join('|');
  return crypto.createHash('sha256').update(payload).digest('hex');
}

function init() {
  if (initialized) return;
  const db = getDb();
  const row = db
    .prepare("SELECT hash_chain FROM audit_events ORDER BY timestamp DESC, event_id DESC LIMIT 1")
    .get();
  lastHash = row ? row.hash_chain : null;
  initialized = true;
  logger.info('Audit logger initialized', { chainHead: lastHash ? 'present' : 'genesis' });
}

/**
 * Append an audit event. Fail-closed: if the audit write fails the caller
 * should treat the operation as failed (audit is a security boundary).
 *
 * @param {object} fields
 * @param {string} fields.actorId - principal id
 * @param {string} fields.principalType
 * @param {string} fields.projectId
 * @param {string} fields.operation
 * @param {string} fields.authorizationDecision - 'allowed' | 'denied'
 * @param {object} [fields.options] - targetRecordId, reason, correlationId, details
 */
function log(fields) {
  const db = getDb();
  if (!initialized) init();

  const eventId = crypto.randomUUID();
  const timestamp = new Date().toISOString();
  const correlationId =
    fields.correlationId || crypto.randomUUID();
  const details = fields.details ? JSON.stringify(redactDetails(fields.details)) : null;
  const hashChain = computeHashChain(lastHash, {
    timestamp,
    actor_id: fields.actorId || null,
    project_id: fields.projectId || null,
    operation: fields.operation,
    target_record_id: fields.targetRecordId || null,
    authorization_decision: fields.authorizationDecision,
    reason: fields.reason || null,
    correlation_id: correlationId,
    details: fields.details || {},
  });

  const insert = db.prepare(
    `INSERT INTO audit_events
       (event_id, timestamp, actor_id, principal_type, project_id, operation,
        target_record_id, authorization_decision, reason, correlation_id, details, hash_chain)
     VALUES (@eventId, @timestamp, @actorId, @principalType, @projectId, @operation,
             @targetRecordId, @authorizationDecision, @reason, @correlationId, @details, @hashChain)`
  );
  const tx = db.transaction(() => {
    insert.run({
      eventId,
      timestamp,
      actorId: fields.actorId || null,
      principalType: fields.principalType || null,
      projectId: fields.projectId || null,
      operation: fields.operation,
      targetRecordId: fields.targetRecordId || null,
      authorizationDecision: fields.authorizationDecision,
      reason: fields.reason || null,
      correlationId,
      details,
      hashChain,
    });
    lastHash = hashChain;
  });
  tx();

  logger.debug('Audit event recorded', {
    eventId,
    operation: fields.operation,
    decision: fields.authorizationDecision,
    projectId: fields.projectId,
    actorId: fields.actorId,
  });

  return { eventId, timestamp, hashChain };
}

function getChainHead() {
  if (!initialized) init();
  return lastHash;
}

function verifyChain() {
  const db = getDb();
  const rows = db
    .prepare(
      `SELECT event_id, timestamp, actor_id, principal_type, project_id, operation,
              target_record_id, authorization_decision, reason, correlation_id, details, hash_chain
       FROM audit_events ORDER BY timestamp ASC, event_id ASC`
    )
    .all();
  let previous = null;
  for (const row of rows) {
    const expected = computeHashChain(previous, {
      timestamp: row.timestamp,
      actor_id: row.actor_id,
      project_id: row.project_id,
      operation: row.operation,
      target_record_id: row.target_record_id,
      authorization_decision: row.authorization_decision,
      reason: row.reason,
      correlation_id: row.correlation_id,
      details: row.details ? JSON.parse(row.details) : {},
    });
    if (expected !== row.hash_chain) {
      return { valid: false, firstBrokenEvent: row.event_id };
    }
    previous = row.hash_chain;
  }
  return { valid: true, count: rows.length };
}

module.exports = { log, init, getChainHead, verifyChain };
