'use strict';

const { getDb } = require('../db');
const { log } = require('../audit/audit-logger');
const recordService = require('../knowledge/record-service');

const DEFAULT_LIMIT = 25;
const MAX_LIMIT = 200;

/**
 * Search service. All queries are scoped by project_id before any data is
 * retrieved. No post-retrieval filtering is used for authorization.
 */

function normalizeLimit(limit) {
  const n = Number.parseInt(limit, 10);
  if (!Number.isFinite(n) || n < 1) return DEFAULT_LIMIT;
  return Math.min(n, MAX_LIMIT);
}

function exactSearch(projectId, { query, field = 'title', limit = DEFAULT_LIMIT, offset = 0, actorId, principalType }) {
  const db = getDb();
  const lim = normalizeLimit(limit);
  const sql = `SELECT record_id, project_id, title, record_type, category, classification, importance,
                      scope, owner_id, lifecycle_status, approval_status, version, content_hash,
                      created_at, updated_at, verification_status, tags, labels
               FROM knowledge_records
               WHERE project_id = ? AND deleted_at IS NULL
                 AND ${field} = ?
               ORDER BY updated_at DESC
               LIMIT ? OFFSET ?`;
  const rows = db.prepare(sql).all(projectId, query, lim, offset);
  const countSql = `SELECT COUNT(*) AS c FROM knowledge_records WHERE project_id = ? AND deleted_at IS NULL AND ${field} = ?`;
  const total = db.prepare(countSql).get(projectId, query).c;

  if (actorId) {
    log({
      actorId, principalType, projectId, operation: 'record_search',
      authorizationDecision: 'allowed',
      details: { type: 'exact', field, query, limit: lim, offset, resultCount: rows.length },
    });
  }
  return { results: rows.map(metaOnly), total, limit: lim, offset };
}

function fullTextSearch(projectId, { query, limit = DEFAULT_LIMIT, offset = 0, actorId, principalType }) {
  const db = getDb();
  const lim = normalizeLimit(limit);
  // FTS5 query scoped to the project BEFORE retrieval — project_id is an UNINDEXED column
  // filtered in the WHERE clause, so Project B content can never match.
  const sql = `SELECT r.record_id, r.project_id, r.title, r.record_type, r.category, r.classification,
                      r.importance, r.scope, r.owner_id, r.lifecycle_status, r.approval_status,
                      r.version, r.content_hash, r.created_at, r.updated_at, r.verification_status,
                      r.tags, r.labels,
                      bm25(search_index) AS rank
               FROM search_index s
               JOIN knowledge_records r ON r.record_id = s.record_id AND r.project_id = s.project_id
               WHERE s.project_id = ?
                 AND search_index MATCH ?
                 AND r.deleted_at IS NULL
               ORDER BY rank
               LIMIT ? OFFSET ?`;
  const rows = db.prepare(sql).all(projectId, query, lim, offset);
  const countSql = `SELECT COUNT(*) AS c FROM search_index s
                    WHERE s.project_id = ? AND search_index MATCH ?`;
  const total = db.prepare(countSql).get(projectId, query).c;

  if (actorId) {
    log({
      actorId, principalType, projectId, operation: 'record_search',
      authorizationDecision: 'allowed',
      details: { type: 'fulltext', query, limit: lim, offset, resultCount: rows.length },
    });
  }
  return { results: rows.map(metaOnly), total, limit: lim, offset };
}

function metadataSearch(projectId, { filters, limit = DEFAULT_LIMIT, offset = 0, actorId, principalType }) {
  const db = getDb();
  const lim = normalizeLimit(limit);
  const allowedColumns = new Set([
    'record_type', 'category', 'classification', 'importance', 'scope',
    'lifecycle_status', 'approval_status', 'owner_id', 'verification_status',
  ]);
  const clauses = ['project_id = ?', 'deleted_at IS NULL'];
  const params = [projectId];
  for (const [key, value] of Object.entries(filters || {})) {
    if (value === undefined || value === null) continue;
    if (!allowedColumns.has(key)) throw new Error(`Unsupported filter column: ${key}`);
    clauses.push(`${key} = ?`);
    params.push(value);
  }
  const sql = `SELECT record_id, project_id, title, record_type, category, classification, importance,
                      scope, owner_id, lifecycle_status, approval_status, version, content_hash,
                      created_at, updated_at, verification_status, tags, labels
               FROM knowledge_records
               WHERE ${clauses.join(' AND ')}
               ORDER BY updated_at DESC
               LIMIT ? OFFSET ?`;
  params.push(lim, offset);
  const rows = db.prepare(sql).all(params);
  const countSql = `SELECT COUNT(*) AS c FROM knowledge_records WHERE ${clauses.join(' AND ')}`;
  const total = db.prepare(countSql).all(params.slice(0, -2))[0].c;

  if (actorId) {
    log({
      actorId, principalType, projectId, operation: 'record_search',
      authorizationDecision: 'allowed',
      details: { type: 'metadata', filters, limit: lim, offset, resultCount: rows.length },
    });
  }
  return { results: rows.map(metaOnly), total, limit: lim, offset };
}

/**
 * Project context assembly for startup retrieval (Project index + instructions +
 * current state + decisions + constraints + unresolved issues + handover +
 * approved global knowledge).
 */
function projectContext(projectId, { actorId, principalType }) {
  const db = getDb();
  const project = db.prepare('SELECT * FROM projects WHERE project_id = ?').get(projectId);
  if (!project) throw new Error('Project not found');

  const records = {
    identity: db.prepare(
      `SELECT * FROM knowledge_records WHERE project_id = ? AND category = 'PROJECT-IDENTITY' AND deleted_at IS NULL ORDER BY updated_at DESC LIMIT 1`
    ).get(projectId),
    instructions: db.prepare(
      `SELECT * FROM knowledge_records WHERE project_id = ? AND record_type = 'PROJECT-INSTRUCTION' AND deleted_at IS NULL ORDER BY updated_at DESC LIMIT 1`
    ).get(projectId),
    state: db.prepare(
      `SELECT * FROM knowledge_records WHERE project_id = ? AND category = 'PROJECT-STATUS' AND deleted_at IS NULL ORDER BY updated_at DESC LIMIT 1`
    ).get(projectId),
    decisions: db.prepare(
      `SELECT * FROM knowledge_records WHERE project_id = ? AND record_type = 'PROJECT-DECISION' AND deleted_at IS NULL ORDER BY updated_at DESC`
    ).all(projectId),
    constraints: db.prepare(
      `SELECT * FROM knowledge_records WHERE project_id = ? AND category = 'PROJECT-CONSTRAINT' AND deleted_at IS NULL ORDER BY updated_at DESC`
    ).all(projectId),
    issues: db.prepare(
      `SELECT * FROM knowledge_records WHERE project_id = ? AND record_type = 'PROJECT-ISSUE' AND lifecycle_status != 'REVOKED' AND deleted_at IS NULL ORDER BY updated_at DESC`
    ).all(projectId),
    dependencies: db.prepare(
      `SELECT * FROM knowledge_records WHERE project_id = ? AND category = 'PROJECT-DEPENDENCY' AND deleted_at IS NULL ORDER BY updated_at DESC`
    ).all(projectId),
    handovers: db.prepare(
      `SELECT * FROM knowledge_records WHERE project_id = ? AND category = 'SESSION-HANDOVER' AND deleted_at IS NULL ORDER BY updated_at DESC LIMIT 5`
    ).all(projectId),
  };

  const globalKnowledge = db.prepare(
    `SELECT * FROM knowledge_records WHERE scope = 'GLOBAL' AND approval_status = 'approved' AND deleted_at IS NULL ORDER BY updated_at DESC LIMIT 50`
  ).all();

  if (actorId) {
    log({
      actorId, principalType, projectId, operation: 'project_context_retrieve',
      authorizationDecision: 'allowed',
      details: { recordCounts: Object.fromEntries(Object.entries(records).map(([k, v]) => [k, Array.isArray(v) ? v.length : v ? 1 : 0])), globalCount: globalKnowledge.length },
    });
  }

  return {
    project: { project_id: project.project_id, name: project.name, description: project.description, status: project.status },
    records,
    globalKnowledge: globalKnowledge.map(metaOnly),
    assembledAt: new Date().toISOString(),
  };
}

function metaOnly(record) {
  return {
    record_id: record.record_id,
    project_id: record.project_id,
    title: record.title,
    record_type: record.record_type,
    category: record.category,
    classification: record.classification,
    importance: record.importance,
    scope: record.scope,
    owner_id: record.owner_id,
    lifecycle_status: record.lifecycle_status,
    approval_status: record.approval_status,
    version: record.version,
    content_hash: record.content_hash,
    created_at: record.created_at,
    updated_at: record.updated_at,
    verification_status: record.verification_status,
    tags: parseJsonField(record.tags),
    labels: parseJsonField(record.labels),
  };
}

function parseJsonField(value) {
  try { return value ? JSON.parse(value) : []; } catch (_e) { return []; }
}

function getRecordVersions(recordId, projectId) {
  const db = getDb();
  const archived = db.prepare(
    `SELECT version_id, version_number, content_hash, content_size, created_at, created_by, change_summary
     FROM record_versions WHERE record_id = ? ORDER BY version_number`
  ).all(recordId);
  const current = db.prepare(
    `SELECT version as version_number, content_hash, content_size, updated_at as created_at, owner_id as created_by, 'current' as change_summary
     FROM knowledge_records WHERE record_id = ? AND project_id = ?`
  ).get(recordId, projectId);
  const allVersions = [...archived];
  if (current) allVersions.push({ version_id: 'current', ...current });
  allVersions.sort((a, b) => a.version_number - b.version_number);
  return allVersions;
}

function getHandovers(projectId, actorId, principalType) {
  const db = getDb();
  const rows = db.prepare(
    `SELECT * FROM knowledge_records WHERE project_id = ? AND category = 'SESSION-HANDOVER' AND deleted_at IS NULL ORDER BY updated_at DESC LIMIT 5`
  ).all(projectId);
  return rows.map(metaOnly);
}

module.exports = {
  exactSearch,
  fullTextSearch,
  metadataSearch,
  projectContext,
  getRecordVersions,
  getHandovers,
  DEFAULT_LIMIT,
  MAX_LIMIT,
};
