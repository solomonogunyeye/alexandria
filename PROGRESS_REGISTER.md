# Alexandria Project Progress Register

**Branch:** `arena/ee543861-alexandria` (branched from `master` @ `4f13319bcc928850ed6a0da35e50b51e01de7653`)  
**Stack:** Node.js v22 + Express + SQLite (better-sqlite3, FTS5) + Zod + Vitest + MCP SDK + vanilla-JS frontend  
**Architecture basis:** Existing Checkpoint 0–2A documentation (requirements, threat model, access control policy, acceptance criteria, component/data/security architecture). No existing implementation code.

## Phases (per directive Parts XII–XIX)

| Phase | Objective | Status |
|-------|-----------|--------|
| 0 | Repository recovery & implementation readiness | DONE — repo inspected, docs reconciled, env verified (Node 22.22.3, npm, Python 3.11) |
| 1 | Core project foundation (config, logging, db, migrations, health) | DONE — all modules implemented, DB initialized, health verified |
| 2 | Security foundation (principals, auth, sessions, authorization, audit) | DONE — all modules implemented, datetime('now') bug fixed, fail-closed auth verified |
| 3 | Core storage & project registry (records, content storage, integrity) | DONE — storage.js, record-service.js, project-service.js implemented |
| 4 | Knowledge filing engine (classification, dedup, conflicts, approvals, receipts) | DONE — filing.js implemented, end-to-end file flow verified |
| 5 | Retrieval & context engine (exact/FTS5 search, filtering, context assembly, cache) | DONE — search-service.js, cache-service.js implemented, search verified |
| 6 | Human-facing application (dashboard, projects, knowledge, security admin, backup) | PLANNED — REST API routes implemented, frontend not yet started |
| 7 | MCP integration | PLANNED — @modelcontextprotocol/sdk installed, server not yet built |
| 8 | REST API & CLI + OpenAPI | DONE — REST API implemented with full flow verified, 8 integration tests passing, CLI built (scripts/cli.js with init-db, health, register, login, create-project, list-projects, add-member, file-record, search, backup, verify-backup, restore-backup, list-backups) |
| 9 | AI platform integration & handovers | PLANNED |
| 10 | Backup, recovery & resilience (encryption, restore, index rebuild) | DONE — backup-service.js implemented |
| 11 | Security & adversarial verification (30 adversarial tests) | DONE — 30 adversarial tests (AC-018.1-30) all passing, vitest suite with 88 tests across 9 files |
| 12 | Release & deployment (install guide, packaging, docs) | PLANNED |

## Implementation conventions
- All DB queries are project-scoped (`WHERE project_id = ?`) — no post-retrieval filtering.
- Session tokens stored as SHA-256 hash + salt (never plaintext).
- Passwords hashed with scrypt + random salt.
- Session cookie: httpOnly, same-site.
- In-memory authorization-scoped cache only (no persistent plaintext cache).
- Backups encrypted with AES-256-GCM using a master key (key file or ALEXANDRIA_MASTER_KEY env).
- Same-user OS-level limitation documented per MASTER_POLICY §13 (threat model §6).

## Files changed this session
(Updated at end of each checkpoint.)

## Files changed this session
- scripts/cli.js — Phase 8 CLI: init-db, health, register, login, create-project, list-projects, add-member, file-record, search, backup, verify-backup, restore-backup, list-backups
- src/knowledge/record-service.js — Added `category = 'general'` default (NOT NULL constraint fix)
- tests/setup.js — Rewritten to use CJS require + setDbForTesting() for vitest module isolation
- vitest.config.js — pool: 'forks', singleFork: true for module isolation
