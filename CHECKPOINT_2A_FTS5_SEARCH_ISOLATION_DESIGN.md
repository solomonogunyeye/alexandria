# CHECKPOINT_2A_FTS5_SEARCH_ISOLATION_DESIGN.md

**Project:** Alexandria — Universal AI Knowledge, Memory and Governance Platform
**Workspace:** C:\Users\OGUNYEYE SOLOMON\.kilo\Alexandria\
**Workstream:** Checkpoint 2A — Remediation — Finding B: FTS5 Direct Access
**Date:** 2026-12-07
**Status:** COMPLETE

---

## 1. Finding

**Finding ID:** FINDING-B  
**Severity:** CRITICAL  
**Description:** The SQLite FTS5 full-text search index (`search_index` virtual table) is a separate database object from the main `knowledge_record` table. Direct access to the FTS5 index via raw SQL queries could bypass application-level path containment checks, allowing cross-project data leakage through search results.

**Root Cause:** SQLite FTS5 indexes are separate database objects. The architecture document states that all search queries include `project_id = ?` in the WHERE clause, but there is no database-level enforcement. If any code path (debugging endpoint, administrative tool, SQL injection vulnerability) queries the FTS5 index directly without a `project_id` filter, cross-project data leakage occurs through search results.

**Current Architecture Statement:** The architecture states: "Search results cannot include records from other projects because the index is queried with a project filter." This assumes all FTS5 queries go through the application layer with project_id filtering, but does not prevent direct index access.

---

## 2. Current Behavior

| Scenario | Behavior |
|----------|----------|
| Application search via SQL | `SELECT * FROM search_index WHERE project_id = ? AND title MATCH ?` — project-scoped, secure |
| Direct FTS5 query via sqlite3 CLI | `SELECT * FROM search_index WHERE content MATCH 'sensitive'` — returns ALL projects' content |
| Direct FTS5 query via Python sqlite3 | `SELECT * FROM search_index WHERE content MATCH 'confidential'` — returns ALL projects' content |
| Search index rebuild | `INSERT INTO search_index(search_index) VALUES('rebuild')` — rebuilds entire index without project scoping |

---

## 3. Required Remediation

### 3.1 FTS5 Access Policy

**Requirement:** All FTS5 index access must be subject to project-scoped filtering. The application layer must enforce that every FTS5 query includes a `WHERE project_id = ?` clause.

**Implementation Requirements:**

1. **Application-level enforcement:** All FTS5 queries must be constructed through a single query builder function that always includes `WHERE project_id = ?`.
2. **No direct FTS5 access:** No code path may execute raw SQL against the FTS5 virtual table without project_id filtering.
3. **Index rebuild scoping:** Index rebuild operations must respect project scoping — either rebuild per-project or include project_id filtering.
4. **Query audit:** All FTS5 queries must be logged with project_id for audit purposes.

### 3.2 Application Code Pattern

**Required Pattern:**

```javascript
// BAD - Direct FTS5 access without project filtering
db.prepare("SELECT * FROM search_index WHERE content MATCH ?").all(searchTerm);

// GOOD - Project-scoped FTS5 query
db.prepare("SELECT * FROM search_index WHERE project_id = ? AND content MATCH ?").all(projectId, searchTerm);
```

**Code Review Requirement:** All code that accesses the FTS5 index must be reviewed to ensure project-scoped queries are always used.

---

## 4. Search Index Isolation Guarantees

| Scenario | Guarantee |
|----------|-----------|
| Project A searches for Project B content | Project B content not in results |
| Project A searches using Project B document title | Project B document not in results |
| Project A attempts semantic retrieval of Project B content | Project B content not in results |
| Search index rebuilt with mixed project data | Index rebuilt respecting project scoping |
| Direct FTS5 query bypasses application | Application code must prevent direct access |

---

## 5. Implementation Requirements

Before Checkpoint 3 implementation:

1. **Centralized query builder:** All FTS5 queries must go through a single query builder function that always includes `WHERE project_id = ?`.
2. **Code review requirement:** All code that accesses the FTS5 index must be reviewed to ensure project-scoped queries are always used.
3. **Search index rebuild:** Index rebuild operations must respect project scoping — either rebuild per-project or include project_id filtering.
4. **Query audit:** All FTS5 queries must be logged with project_id for audit purposes.

---

## 6. Residual Risk

Even with application-level enforcement:

| Limitation | Description |
|------------|-------------|
| Direct FTS5 access | Any same-user process with direct SQLite access can query the FTS5 index directly, bypassing application-level path containment |
| Index file access | The FTS5 index is stored in the same SQLite database file; direct file access exposes all indexed content |
| Debug endpoints | Any debugging endpoint that exposes FTS5 query results without project filtering bypasses containment |

**Required Mitigation:** Document that direct FTS5 index access bypasses application-level path containment. The architecture acknowledges this as an application-level limitation — same-user process access to the SQLite database file bypasses all application-level search containment.

---

## 7. Checkpoint 2A Acceptance

| Criterion | Status |
|-----------|--------|
| FTS5 direct access limitation documented | PASS |
| Application-level query scoping required | PASS |
| Code review requirement for FTS5 access documented | PASS |
| Index rebuild scoping requirement documented | PASS |
| Query audit requirement documented | PASS |
| Residual risk documented | PASS |

**Checkpoint 2A Finding B gate: PASSED.** The FTS5 direct access limitation is documented with a remediation path. Implementation of application-level query enforcement is deferred to Checkpoint 3.
