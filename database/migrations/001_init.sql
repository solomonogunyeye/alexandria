-- Alexandria schema v1 — Core storage and project registry
-- Idempotent: every statement uses IF NOT EXISTS / IF NOT EXISTS indexes.

PRAGMA foreign_keys = ON;

-- Schema version tracking is managed by the migration runner (table created there),
-- but we guard here as well for safety.
CREATE TABLE IF NOT EXISTS schema_version (
  version INTEGER PRIMARY KEY,
  applied_at TEXT NOT NULL DEFAULT (datetime('now'))
);

-- Principals: human users (owner, project_admin, project_contributor, read_only_user)
-- and AI agents (principal_type = 'agent').
CREATE TABLE IF NOT EXISTS principals (
  principal_id TEXT PRIMARY KEY,
  principal_type TEXT NOT NULL CHECK (principal_type IN ('owner','project_admin','project_contributor','read_only_user','agent','system')),
  auth_identifier TEXT UNIQUE NOT NULL,
  password_hash TEXT,
  password_salt TEXT,
  is_active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

-- Projects: governed knowledge containers.
CREATE TABLE IF NOT EXISTS projects (
  project_id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  description TEXT,
  status TEXT NOT NULL CHECK (status IN ('active','archived','disabled')) DEFAULT 'active',
  owner_id TEXT NOT NULL REFERENCES principals(principal_id),
  access_policy TEXT NOT NULL DEFAULT '{"read":[],"write":[],"approve":[],"share":[],"publish_global":[]}',
  classification TEXT NOT NULL DEFAULT 'INTERNAL',
  retention_policy TEXT NOT NULL DEFAULT '90 days',
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  archived_at TEXT
);

-- Project membership / role assignments.
CREATE TABLE IF NOT EXISTS project_members (
  project_id TEXT NOT NULL REFERENCES projects(project_id) ON DELETE CASCADE,
  principal_id TEXT NOT NULL REFERENCES principals(principal_id) ON DELETE CASCADE,
  role TEXT NOT NULL CHECK (role IN ('project_admin','project_contributor','read_only_user')),
  granted_by TEXT NOT NULL REFERENCES principals(principal_id),
  granted_at TEXT NOT NULL DEFAULT (datetime('now')),
  expires_at TEXT,
  revoked_at TEXT,
  PRIMARY KEY (project_id, principal_id)
);
CREATE INDEX IF NOT EXISTS idx_project_members_principal ON project_members(principal_id);

-- Knowledge records: metadata stored here; canonical content stored as files.
CREATE TABLE IF NOT EXISTS knowledge_records (
  record_id TEXT PRIMARY KEY,
  project_id TEXT NOT NULL REFERENCES projects(project_id),
  title TEXT NOT NULL,
  record_type TEXT NOT NULL,
  category TEXT NOT NULL,
  classification TEXT NOT NULL DEFAULT 'INTERNAL',
  importance TEXT NOT NULL DEFAULT 'NORMAL',
  scope TEXT NOT NULL DEFAULT 'PROJECT',
  owner_id TEXT NOT NULL REFERENCES principals(principal_id),
  lifecycle_status TEXT NOT NULL CHECK (lifecycle_status IN ('INGESTED','CLASSIFICATION_PENDING','CLASSIFIED','UNDER_REVIEW','APPROVED','ACTIVE','SUPERSEDED','REVOKED','ARCHIVED','QUARANTINED')) DEFAULT 'CLASSIFICATION_PENDING',
  approval_status TEXT NOT NULL CHECK (approval_status IN ('pending','approved','rejected','revoked')) DEFAULT 'pending',
  source_type TEXT,
  source_reference TEXT,
  originating_model TEXT,
  originating_agent TEXT,
  submitted_by TEXT REFERENCES principals(principal_id),
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  verification_status TEXT NOT NULL DEFAULT 'UNVERIFIED',
  confidence REAL,
  version INTEGER NOT NULL DEFAULT 1,
  previous_record_id TEXT REFERENCES knowledge_records(record_id),
  content_path TEXT NOT NULL,
  content_hash TEXT NOT NULL,
  content_size INTEGER NOT NULL,
  integrity_algorithm TEXT NOT NULL DEFAULT 'SHA-256',
  tags TEXT NOT NULL DEFAULT '[]',
  labels TEXT NOT NULL DEFAULT '[]',
  access_policy TEXT NOT NULL DEFAULT '{"read":[],"write":[],"approve":[]}',
  retention_policy TEXT,
  expires_at TEXT,
  schema_version TEXT NOT NULL DEFAULT '1.0',
  deleted_at TEXT
);
CREATE INDEX IF NOT EXISTS idx_knowledge_records_project ON knowledge_records(project_id);
CREATE INDEX IF NOT EXISTS idx_knowledge_records_scope ON knowledge_records(scope);
CREATE INDEX IF NOT EXISTS idx_knowledge_records_status ON knowledge_records(lifecycle_status, approval_status);
CREATE INDEX IF NOT EXISTS idx_knowledge_records_created ON knowledge_records(created_at);
CREATE INDEX IF NOT EXISTS idx_knowledge_records_deleted ON knowledge_records(deleted_at);

-- Version history: every superseded version is preserved.
CREATE TABLE IF NOT EXISTS record_versions (
  version_id TEXT PRIMARY KEY,
  record_id TEXT NOT NULL REFERENCES knowledge_records(record_id) ON DELETE CASCADE,
  version_number INTEGER NOT NULL,
  content_path TEXT NOT NULL,
  content_hash TEXT NOT NULL,
  content_size INTEGER NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  created_by TEXT REFERENCES principals(principal_id),
  change_summary TEXT,
  UNIQUE (record_id, version_number)
);
CREATE INDEX IF NOT EXISTS idx_record_versions_record ON record_versions(record_id);

-- Approvals (global publication, record promotion, etc.)
CREATE TABLE IF NOT EXISTS approvals (
  approval_id TEXT PRIMARY KEY,
  record_id TEXT NOT NULL REFERENCES knowledge_records(record_id) ON DELETE CASCADE,
  approver_id TEXT REFERENCES principals(principal_id),
  decision TEXT NOT NULL CHECK (decision IN ('approved','rejected','revoked')),
  reason TEXT,
  scope TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_approvals_record ON approvals(record_id);

-- Cross-project sharing grants (explicit, scoped, auditable).
CREATE TABLE IF NOT EXISTS sharing_grants (
  grant_id TEXT PRIMARY KEY,
  record_id TEXT NOT NULL REFERENCES knowledge_records(record_id) ON DELETE CASCADE,
  grantor_id TEXT NOT NULL REFERENCES principals(principal_id),
  grantee_id TEXT NOT NULL REFERENCES principals(principal_id),
  grant_type TEXT NOT NULL CHECK (grant_type IN ('one-time','time-limited','record-specific','read-only')),
  scope TEXT NOT NULL,
  operations TEXT NOT NULL DEFAULT '["read"]',
  granted_at TEXT NOT NULL DEFAULT (datetime('now')),
  expires_at TEXT,
  revoked_at TEXT,
  revoked_by TEXT REFERENCES principals(principal_id),
  used_count INTEGER NOT NULL DEFAULT 0,
  max_uses INTEGER
);
CREATE INDEX IF NOT EXISTS idx_sharing_grants_record ON sharing_grants(record_id);
CREATE INDEX IF NOT EXISTS idx_sharing_grants_grantee ON sharing_grants(grantee_id);

-- Sessions with hashed session tokens (never plaintext).
CREATE TABLE IF NOT EXISTS sessions (
  session_id TEXT PRIMARY KEY,
  principal_id TEXT NOT NULL REFERENCES principals(principal_id) ON DELETE CASCADE,
  project_id TEXT NOT NULL REFERENCES projects(project_id),
  session_token_hash TEXT NOT NULL,
  session_token_salt TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  last_accessed_at TEXT NOT NULL,
  is_active INTEGER NOT NULL DEFAULT 1,
  permissions TEXT NOT NULL DEFAULT '[]',
  revoked_at TEXT,
  revoked_by TEXT REFERENCES principals(principal_id)
);
CREATE INDEX IF NOT EXISTS idx_sessions_principal ON sessions(principal_id);
CREATE INDEX IF NOT EXISTS idx_sessions_project ON sessions(project_id);
CREATE INDEX IF NOT EXISTS idx_sessions_token_hash ON sessions(session_token_hash);

-- Audit events: append-only security-relevant event log with hash chain.
CREATE TABLE IF NOT EXISTS audit_events (
  event_id TEXT PRIMARY KEY,
  timestamp TEXT NOT NULL DEFAULT (datetime('now')),
  actor_id TEXT,
  principal_type TEXT,
  project_id TEXT,
  operation TEXT NOT NULL,
  target_record_id TEXT,
  authorization_decision TEXT NOT NULL CHECK (authorization_decision IN ('allowed','denied')),
  reason TEXT,
  correlation_id TEXT,
  details TEXT,
  hash_chain TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_audit_events_actor ON audit_events(actor_id);
CREATE INDEX IF NOT EXISTS idx_audit_events_project ON audit_events(project_id);
CREATE INDEX IF NOT EXISTS idx_audit_events_operation ON audit_events(operation);
CREATE INDEX IF NOT EXISTS idx_audit_events_decision ON audit_events(authorization_decision);
CREATE INDEX IF NOT EXISTS idx_audit_events_timestamp ON audit_events(timestamp);

-- Full-text search index, project-scoped at query time (WHERE project_id = ?).
-- Maintained by the knowledge service alongside knowledge_records.
CREATE VIRTUAL TABLE IF NOT EXISTS search_index USING fts5(
  record_id UNINDEXED,
  project_id UNINDEXED,
  title,
  content
);
