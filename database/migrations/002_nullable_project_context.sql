-- Schema v2: allow sessions without an active project context (fail-closed).
-- SQLite does not support ALTER COLUMN DROP NOT NULL, so the table is rebuilt.
-- A session with project_id IS NULL cannot perform any data operations.

CREATE TABLE sessions_new (
  session_id TEXT PRIMARY KEY,
  principal_id TEXT NOT NULL REFERENCES principals(principal_id) ON DELETE CASCADE,
  project_id TEXT REFERENCES projects(project_id),
  session_token_hash TEXT NOT NULL,
  session_token_salt TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  last_accessed_at TEXT NOT NULL,
  is_active INTEGER NOT NULL DEFAULT 1,
  permissions TEXT NOT NULL DEFAULT '[]',
  revoked_at TEXT,
  revoked_by TEXT REFERENCES principals(principal_id)
);

INSERT INTO sessions_new
  (session_id, principal_id, project_id, session_token_hash, session_token_salt,
   expires_at, last_accessed_at, is_active, permissions, revoked_at, revoked_by)
SELECT session_id, principal_id, project_id, session_token_hash, session_token_salt,
       expires_at, last_accessed_at, is_active, permissions, revoked_at, revoked_by
FROM sessions;

DROP TABLE sessions;

ALTER TABLE sessions_new RENAME TO sessions;

CREATE INDEX IF NOT EXISTS idx_sessions_principal ON sessions(principal_id);
CREATE INDEX IF NOT EXISTS idx_sessions_project ON sessions(project_id);
CREATE INDEX IF NOT EXISTS idx_sessions_token_hash ON sessions(session_token_hash);
