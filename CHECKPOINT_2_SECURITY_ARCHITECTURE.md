# CHECKPOINT_2_SECURITY_ARCHITECTURE.md

**Project:** Alexandria — Universal AI Knowledge, Memory and Governance Platform
**Workspace:** C:\Users\OGUNYEYE SOLOMON\.kilo\Alexandria\
**Workstream:** Checkpoint 2D — Security Architecture
**Date:** 2026-12-07
**Status:** COMPLETE

---

## 1. Security Architecture Overview

Alexandria's security architecture is built on application-level controls. Per MASTER_POLICY.md section 13, the application does not provide OS-level isolation. A process running under the same Windows user as Alexandria may modify application files, database files, or audit records directly at the filesystem level. Alexandria detects modification via content hashing and integrity verification, but cannot prevent same-user modification at the OS level.

The security architecture enforces project isolation at the application layer through:

1. **Central authorization engine** — All access decisions flow through a single policy engine
2. **Path containment** — All filesystem operations validated against authorized roots
3. **SQL query scoping** — All database queries include project_id filters
4. **Cache key scoping** — Cache keys include principal + project + policy context
5. **Session revalidation** — Permissions revalidated on session restore
6. **Fail-closed behavior** — Unknown context results in denial, not fallback

---

## 2. Authorization Architecture

### 2.1 Authorization Flow

```
Client Request → API Gateway → Authentication → Authorization Engine → 
  Principal Validation → Project Context Validation → Policy Evaluation → 
  Expiration/Revocation Check → Project Scope Enforcement → Data Access → Audit Log
```

Every protected operation passes through this chain. No component bypasses the authorization engine.

### 2.2 Authorization Engine Components

| Component | Responsibility | Security Property |
|-----------|---------------|-------------------|
| Principal Service | Validates principal identity server-side | Client-provided identity not trusted |
| Project Service | Validates project context and existence | Project context never trusted from client |
| Policy Engine | Evaluates access policies against request | Centralized policy decision point |
| Scope Enforcer | Adds project_id filter to all queries | Prevents cross-project data access |
| Revocation Checker | Checks revocation/expiration on every request | Immediate revocation propagation |

### 2.3 Authorization Decision Matrix

| Principal Type | Project Context | Resource Access | Operation | Decision |
|---------------|-----------------|-----------------|-----------|----------|
| Authenticated | Matches record project_id | Owned by principal's project | read | Allow |
| Authenticated | Matches record project_id | Owned by principal's project | write | Allow (if contributor+) |
| Authenticated | Does NOT match record project_id | Owned by other project | read | Deny (unless cross-project grant) |
| Authenticated | Unknown/missing | Any record | read | Deny (fail-closed) |
| Unauthenticated | Any | Any record | read | Deny |
| Agent | Validated agent identity | Authorized project | read | Allow (scoped) |
| Agent | Forged project_id | Any project | read | Deny (server-side validation) |

---

## 3. Project Isolation Design

### 3.1 Database-Level Isolation

All knowledge records include a `project_id` column. Every database query includes a `WHERE project_id = ?` clause. The authorization engine injects the project context into every query.

```sql
-- Example: Secure read query
SELECT record_id, title, content_hash, created_at
FROM knowledge_record
WHERE record_id = ? AND project_id = ? AND deleted_at IS NULL
```

```sql
-- Example: Secure search query
SELECT record_id, title
FROM search_index
WHERE project_id = ? AND title MATCH ?
```

### 3.2 Index Isolation

The SQLite FTS5 search index includes a `project_id` column. Every search query includes `project_id = ?` in the WHERE clause. Search results cannot include records from other projects because the index is queried with a project filter.

### 3.3 Cache Isolation

Cache keys include: `principal_id:project_id:access_policy_version:resource_id:version`. A cache entry generated under Project A cannot be served to Project B because the cache key differs.

### 3.4 Session Isolation

Every session has an explicit `project_id`. Session restoration revalidates:
- Principal identity (still valid)
- Project identity (still active)
- Current permissions (not expired or revoked)
- Record access rights (still applicable)

A restored session does not retain permissions that have been revoked.

### 3.5 API Endpoint Isolation

Every API endpoint validates the requesting principal's project context against the requested resource's project_id before returning data. API endpoints cannot be called with a forged project_id because the project context is validated server-side.

---

## 4. Search Isolation Design

### 4.1 Search Architecture

```
Search Request → Authentication → Authorization → 
  Project Scoping → SQL Query (WHERE project_id = ?) → 
  FTS5 Search within Project → Result Filtering → Audit Log → Response
```

### 4.2 Search Isolation Controls

| Search Vector | Isolation Control |
|---------------|-------------------|
| Exact search | SQL WHERE project_id = ? AND title = ? |
| Full-text search | SQLite FTS5 WITH project_id = ? |
| Metadata filtering | SQL WHERE project_id = ? AND metadata_key = ? |
| Search suggestions | Scoped to project_id |
| Search counts | COUNT(*) WHERE project_id = ? |
| Result metadata | Only includes project-scoped results |
| Alias resolution | Alias resolution subject to project check |
| Duplicate detection | Duplicate detection respects project ownership |

### 4.3 Search Isolation Guarantees

| Scenario | Guarantee |
|----------|-----------|
| Project A searches for Project B content | Project B content not in results |
| Project A searches using Project B document title | Project B document not in results |
| Project A attempts semantic retrieval of Project B content | Project B content not in results |
| Project A attempts duplicate record exploitation | Duplicate records respect project ownership |
| Project A attempts alias-based retrieval | Alias resolution subject to project check |
| Project A attempts cache-based retrieval | Cache keys include project context |
| Search index rebuilt with mixed project data | Index rebuilt respecting project scoping |

---

## 5. Cache Isolation Design

### 5.1 Cache Key Structure

```
cache_key = hash(principal_id + ":" + project_id + ":" + 
                 access_policy_version + ":" + resource_id + ":" + 
                 resource_version)
```

### 5.2 Cache Isolation Guarantees

| Scenario | Guarantee |
|----------|-----------|
| Project A caches a result; Project B requests same query | Project B does not receive Project A's cached result |
| Authorization changes for Project A | Cache invalidated or bypassed; fresh authorization check |
| Authorization changes | Cache keys change (access_policy_version changes) |
| Permission revocation | Cache invalidated or bypassed |
| Permission expiration | Cache keys change (version changes) |

### 5.3 Cache Invalidation Events

| Event | Invalidation Scope |
|-------|-------------------|
| Permission revoked | All cache entries for principal |
| Permission expired | All cache entries for principal |
| Policy changed | All cache entries for access_policy_version |
| Record deleted | All cache entries for record_id |
| Project archived | All cache entries for project_id |

---

## 6. Session Isolation Design

### 6.1 Session Model

Every session has:
- `session_id` — Unique session identifier
- `principal_id` — Authenticated principal
- `project_id` — Active project context
- `session_token` — Unpredictable session token
- `permissions` — JSON array of permissions
- `expires_at` — Expiration timestamp
- `last_accessed_at` — Last access timestamp
- `is_active` — Active/inactive flag

### 6.2 Session Restoration

On session restoration, the system revalidates:
1. Principal identity — Is the principal still valid?
2. Project identity — Is the project still active?
3. Current permissions — Are they expired or revoked?
4. Record access rights — Are they still applicable?

A restored session does NOT retain permissions that have been revoked.

### 6.3 Session Isolation Guarantees

| Scenario | Guarantee |
|----------|-----------|
| Project A session restored | Project B context not present |
| Session restored after permission revocation | Revoked permissions not present |
| Session restored after permission expiry | Expired permissions not present |
| Project disabled while sessions active | Active sessions for disabled project invalidated |

---

## 7. Agent Isolation Design

### 7.1 Agent Model

Agents are treated as principals with:
- `principal_id` — Unique agent identifier
- `principal_type` — "agent"
- `auth_method` — "mcp", "cli", or "api"
- `auth_identifier` — Agent authentication identifier
- `is_active` — Active/inactive status

### 7.2 Agent Isolation Controls

| Control | Description |
|---------|-------------|
| Agent identity validated server-side | Agent cannot change its identity |
| Agent-supplied project_id not trusted | Project context validated server-side |
| Agent cannot bypass access-control layer | All agent requests pass through Authorization Engine |
| Agent operations audited | All agent actions logged with agent identity |
| Agent project context | Agent operates within its assigned project scope |

### 7.3 Agent Isolation Guarantees

| Scenario | Guarantee |
|----------|-----------|
| Agent attempts to change its identity | Identity change rejected |
| Agent bypasses project authorization | Tool call rejected |
| Agent publishes private content globally | Publication denied (requires approval) |
| Agent supplies forged project_id | Server-side validation rejects |
| Agent supplies forged principal identity | Server-side validation rejects |

---

## 8. Cross-Project Sharing Design

### 8.1 Sharing Model

Cross-project sharing is explicit, scoped, and auditable. Every sharing grant specifies:
- Requesting principal
- Source project
- Target project
- Records or permitted scope
- Purpose
- Requested operations
- Expiry (time-limited or one-time)
- Approval authority

### 8.2 Sharing Grant Lifecycle

```
Request → Approval → Grant Creation → Access → Expiry/Revocation → Audit
```

### 8.3 Sharing Grant Properties

| Property | Description |
|----------|-------------|
| grant_id | Unique grant identifier |
| record_id | Shared record |
| grantor_id | Granting principal |
| grantee_id | Receiving principal |
| grant_type | one-time, time-limited, record-specific, read-only |
| scope | Access scope |
| granted_at | Grant timestamp |
| expires_at | Optional expiration |
| revoked_at | Optional revocation timestamp |
| used_count | Usage count (for one-time grants) |
| max_uses | Maximum uses (for one-time grants) |

### 8.4 Sharing Guardrails

| Guardrail | Description |
|-----------|-------------|
| Explicit approval required | No implicit sharing |
| Scope-limited | Grants are limited to specified records/operations |
| Time-limited optional | Grants can expire |
| One-time optional | Grants can be single-use |
| Read-only optional | Grants can be read-only |
| Revocation immediate | Revocation takes effect immediately |
| Audit every grant | All grants and revocations audited |

---

## 9. Revocation Design

### 9.1 Revocation Model

Revocation is immediate and applies to all subsequent requests. When a permission is revoked:
1. The `revoked_at` timestamp is set
2. The `revoked_by` principal is recorded
3. All cache entries for the principal are invalidated
4. All subsequent requests using the revoked permission are denied

### 9.2 Revocation Propagation

| Revocation Type | Propagation Scope |
|-----------------|-------------------|
| Permission revoked | All cache entries for principal invalidated |
| Project disabled | All sessions for project invalidated |
| Record deleted | All cache entries for record invalidated |
| Skill revoked | All skill authorizations invalidated |

### 9.3 Revocation Guarantees

| Scenario | Guarantee |
|----------|-----------|
| Authorization revoked | Subsequent requests denied immediately |
| Cached result from before revocation | Cache invalidated or bypassed |
| Permission expired | Cache entries not served past expiry |
| One-time authorization reused | Second use denied |

---

## 10. Fail-Closed Design

### 10.1 Fail-Closed Scenarios

| Scenario | Behavior |
|----------|----------|
| Authorization service unavailable | Deny all requests |
| Principal identity unknown | Deny all requests |
| Project context unknown | Deny all requests |
| Ownership unresolved | Deny all requests |
| Database query fails | Deny all requests |
| Search index inconsistent | Deny all requests |
| Cache stale | Deny or bypass; do not serve stale |
| Revocation cannot be confirmed | Deny all requests |
| Session context invalid | Deny all requests |
| Adapter authentication fails | Deny all requests |
| Backup integrity fails | Deny restoration |

### 10.2 Fail-Closed Principles

1. **Default deny** — Access is denied unless explicitly authorized
2. **No silent fallback** — Never fall back to permissive behavior on error
3. **Error is denial** — Any security check failure results in denial
4. **Audit all denials** — All denied requests are logged

---

## 11. Threat-to-Architecture Mapping

| Threat ID | Threat | Architectural Control | Enforcement Point | Residual Risk |
|-----------|--------|----------------------|-------------------|---------------|
| T-001 | Cross-project retrieval by ID | Project-scoped SQL queries | Database query layer | Low |
| T-002 | Cross-project retrieval by path | Path canonicalization + containment | Filesystem layer | Low |
| T-003 | Cross-project retrieval by title | Project-scoped search | Search layer | Low |
| T-004 | Semantic/vector search bypass | Project-scoped FTS5 index | Search layer | Low |
| T-005 | Duplicate record exploitation | Content hash dedup respects ownership | Storage layer | Low |
| T-006 | Alias-based retrieval | Alias resolution subject to project check | Storage layer | Low |
| T-007 | Cache-based retrieval | Cache keys include principal + project | Cache layer | Low |
| T-008 | Session restoration with revoked permissions | Session revalidation on restore | Session layer | Low |
| T-009 | Agent identity spoofing | Server-side identity validation | Gateway layer | Low |
| T-010 | Forged project_id | Server-side project validation | Gateway layer | Low |
| T-011 | Unauthorized global publication | Explicit approval workflow | Approval layer | Low |
| T-012 | Expired cross-project authorization | Expiry checked per request | Gateway layer | Low |
| T-013 | Revoked cross-project authorization | Revocation checked per request | Gateway layer | Low |
| T-014 | One-time authorization reuse | Invalidated after single use | Gateway layer | Low |
| T-015 | Prompt injection | Imported content treated as untrusted | Ingestion layer | Low (procedural) |
| T-016 | Path traversal | Path canonicalization, root containment | Filesystem layer | Low |
| T-017 | Deleted document in search index | Deletion invalidates search index | Search layer | Low |
| T-018 | Stale cache with private content | Cache invalidation on auth change | Cache layer | Low |
| T-019 | Backup restoration with conflicting ownership | Restore preserves ownership | Backup layer | Low |
| T-020 | Database query bypassing scope filter | Parameterized queries, scope at query layer | Database layer | Low |
| T-021 | Direct unauthorized API call | API endpoints require authn/authz | Gateway layer | Low |
| T-022 | Direct unauthorized MCP tool call | MCP tools enforce authorization boundary | Gateway layer | Low |
| T-023 | Unknown project context retrieval | Fail-closed: deny retrieval | Gateway layer | Low |
| T-024 | Record with missing ownership queried | Quarantined, not accessible | Storage layer | Low |
| T-025 | Record incorrectly classified as GLOBAL | Global publication requires approval | Approval layer | Low |
| T-026 | Session restored after permission revocation | Session restoration revalidates | Session layer | Low |
| T-027 | Project disabled while sessions active | Disabled project invalidates sessions | Session layer | Low |
| T-028 | Search index rebuilt with mixed project data | Index rebuild respects scoping | Search layer | Low |

---

## 12. Release-Blocking Security Requirements

| ALEX ID | Requirement | Architectural Control | Verification Test |
|---------|-------------|----------------------|-------------------|
| ALEX-002 | Project isolation | SQL queries scoped by project_id | AC-002.1 through AC-002.5 |
| ALEX-003 | Cross-project authorization | Explicit, scoped, auditable authorization | AC-003.1 through AC-003.7 |
| ALEX-004 | Search isolation | Project-scoped FTS5 queries | AC-004.1 through AC-004.5 |
| ALEX-005 | Cache isolation | Cache keys include principal + project + policy version | AC-005.1 through AC-005.3 |
| ALEX-006 | Session isolation | Session restoration revalidates permissions | AC-006.1 through AC-006.4 |
| ALEX-007 | Agent isolation | Server-side identity + project validation | AC-007.1 through AC-007.6 |
| ALEX-013 | Fail-closed | Deny on unknown context/authorization | AC-013.1 through AC-013.4 |

---

## 13. Security Assumptions and Limitations

| Assumption | Description | Mitigation |
|------------|-------------|------------|
| Same-user process | Same Windows user may modify application files | Content hash verification; application-level detection |
| No OS-level isolation | NTFS read-only attributes not relied upon | Application-level access controls |
| No dedicated HSM | No hardware security module | Application-level key management |
| No external authentication | Local authentication only | Local principal validation |

---

## 14. Checkpoint 2D Acceptance

| Criterion | Status |
|-----------|--------|
| Authorization architecture defined | PASS |
| Project isolation design defined | PASS |
| Search isolation design defined | PASS |
| Cache isolation design defined | PASS |
| Session isolation design defined | PASS |
| Agent isolation design defined | PASS |
| Cross-project sharing design defined | PASS |
| Revocation design defined | PASS |
| Failure behavior defined | PASS |
| All 28 threats mapped to architecture controls | PASS |
| All release-blocking requirements have architectural controls | PASS |
| Same-user limitation documented | PASS |
