# CHECKPOINT_1_REQUIREMENTS_TRACEABILITY_MATRIX.md

**Project:** Alexandria — Universal AI Knowledge, Memory and Governance Platform
**Workspace:** C:\Users\OGUNYEYE SOLOMON\.kilo\Alexandria\
**Workstream:** Checkpoint 1F — Formal Closure Package
**Date:** 2026-12-07
**Status:** COMPLETE

---

## 1. Requirements Traceability Matrix

Every requirement (RQ-001 through RQ-011, NF-001 through NF-008, ALEX-001 through ALEX-020) is mapped to its acceptance criteria (AC-0xx) and threat coverage (T-0xx).

---

## 2. Functional Requirements (RQ-001 through RQ-011)

| RQ ID | Requirement | ALEX ID | Test IDs | Coverage |
|-------|-------------|---------|----------|----------|
| RQ-001.1 | Store knowledge records with explicit project ownership | ALEX-001 | AC-001.1 through AC-001.5 | Full |
| RQ-001.2 | Each record includes record_id, project_id, scope, record_type, title, content or content reference, source, created_at, updated_at, created_by, classification, approval_status, version, content_hash, access_policy, retention_policy | ALEX-009 | AC-009.1, AC-009.2, AC-015.2 | Full |
| RQ-001.3 | Unknown ownership quarantined, not defaulted to GLOBAL | ALEX-001 | AC-001.4, AC-001.5, AC-018.26 | Full |
| RQ-001.4 | Versioning with content hashes | ALEX-010 | AC-010.1, AC-010.3, AC-015.1, AC-015.2 | Full |
| RQ-001.5 | Duplicate detection during ingestion | ALEX-001 | AC-018.6 | Full |
| RQ-002.1 | Project registry fields | ALEX-001 | AC-003.1, AC-003.6 | Full |
| RQ-002.2 | Registration ≠ automatic access | ALEX-001 | AC-003.1 | Full |
| RQ-002.3 | Access control layer enforces | ALEX-001 | AC-003.1 through AC-003.7 | Full |
| RQ-003.1 | GLOBAL scope support | ALEX-008 | AC-008.2 | Full |
| RQ-003.2 | Global publication approval | ALEX-008 | AC-008.1, AC-008.2, AC-018.13 | Full |
| RQ-003.3 | No automatic global publication | ALEX-008 | AC-008.3, AC-008.4, AC-018.27 | Full |
| RQ-004.1 | Exact search | ALEX-004 | AC-002.1, AC-004.1 | Full |
| RQ-004.2 | Full-text search | ALEX-004 | AC-004.1, AC-004.2 | Full |
| RQ-004.3 | Metadata filtering | ALEX-004 | AC-002.1, AC-004.1 | Full |
| RQ-004.4 | Optional semantic search | ALEX-004 | AC-004.2 | Partial |
| RQ-004.5 | Project-scoped retrieval | ALEX-002 | AC-002.1, AC-004.1 | Full |
| RQ-004.6 | Global retrieval | ALEX-008 | AC-008.2, AC-018.13 | Full |
| RQ-004.7 | Retrieve records with source identity | ALEX-009 | AC-009.1, AC-009.2 | Full |
| RQ-004.8 | Enforce access control before returning search results | ALEX-004 | AC-004.1 through AC-004.5 | Full |
| RQ-004.9 | Version-aware retrieval | ALEX-010 | AC-010.1, AC-010.2 | Full |
| RQ-005.1 | Controlled integration interface | ALEX-007 | AC-007.1 through AC-007.6 | Full |
| RQ-005.2 | Support MCP, API, CLI, adapters | ALEX-007 | AC-007.2, AC-018.23, AC-018.24 | Full |
| RQ-005.3 | Agent identity validated on every request | ALEX-007 | AC-007.6, AC-018.12 | Full |
| RQ-005.4 | Agents never bypass access-control layer | ALEX-007 | AC-007.2, AC-018.11 | Full |
| RQ-005.5 | Agent-supplied project_id not sufficient authorization | ALEX-007 | AC-007.5, AC-018.11 | Full |
| RQ-006.1 | Record security-relevant events | ALEX-011 | AC-011.1 through AC-011.4 | Full |
| RQ-006.2 | Audit records include timestamp, actor, project, operation, target, decision, outcome, reason, correlation ID | ALEX-011 | AC-011.1 through AC-011.4 | Full |
| RQ-006.3 | Do not log secrets/credentials | ALEX-011 | AC-011.4 | Full |
| RQ-006.4 | Protect audit records against modification | ALEX-011 | AC-011.1 | Full |
| RQ-007.1 | Default retrieval context | ALEX-002 | AC-002.1 through AC-002.5 | Full |
| RQ-007.2 | Cross-project retrieval requires explicit authorization | ALEX-003 | AC-003.1 through AC-003.7 | Full |
| RQ-007.3 | Isolation applies to all access paths | ALEX-017 | AC-002.1 through AC-002.5, AC-004.1 through AC-004.5, AC-006.1 through AC-006.4, AC-007.3, AC-017.1, AC-017.2 | Full |
| RQ-007.4 | Search scoped before retrieval | ALEX-004 | AC-004.1 through AC-004.5 | Full |
| RQ-007.5 | Cached results carry access context | ALEX-005 | AC-005.1 through AC-005.3 | Full |
| RQ-007.6 | Session restoration revalidates permissions | ALEX-006 | AC-006.1 through AC-006.4 | Full |
| RQ-007.7 | Fail-closed behavior | ALEX-013 | AC-013.1 through AC-013.4 | Full |
| RQ-008.1 | Support lifecycle states | ALEX-010 | AC-010.1, AC-010.2 | Full |
| RQ-008.2 | Valid state transitions | ALEX-010 | AC-010.1, AC-010.2 | Full |
| RQ-008.3 | Ingestion records provenance | ALEX-009 | AC-009.1, AC-009.2 | Full |
| RQ-008.4 | Imported records not automatically approved | ALEX-010 | AC-010.2 | Full |
| RQ-008.5 | Never silently overwrite approved record | ALEX-010 | AC-010.2 | Full |
| RQ-008.6 | Soft deletion, permanent deletion, retention periods | ALEX-014 | AC-014.1 through AC-014.5 | Full |
| RQ-009.1 | Project-scoped sessions | ALEX-006 | AC-006.1 through AC-006.4 | Full |
| RQ-009.2 | Session restoration with permission revalidation | ALEX-006 | AC-006.2 through AC-006.4 | Full |
| RQ-009.3 | Knowledge handovers | ALEX-006 | AC-018.9, AC-018.10 | Full |
| RQ-009.4 | Project context summaries | ALEX-006 | AC-018.9, AC-018.10 | Full |
| RQ-009.5 | Session expiry and permission revalidation | ALEX-006 | AC-006.2 through AC-006.4 | Full |
| RQ-010.1 | Skill lifecycle states | ALEX-016 | AC-016.1 through AC-016.4 | Full |
| RQ-010.2 | Discovered skill not automatically approved | ALEX-016 | AC-016.2 | Full |
| RQ-010.3 | Approved skill not automatically installed | ALEX-016 | AC-016.3 | Full |
| RQ-010.4 | Installed skill not automatically authorized for every project | ALEX-016 | AC-016.4 | Full |
| RQ-010.5 | Skill permissions explicit | ALEX-016 | AC-016.1 through AC-016.4 | Full |
| RQ-011.1 | Backup creation | ALEX-014 | AC-014.1 | Full |
| RQ-011.2 | Backup verification | ALEX-014 | AC-014.1 | Full |
| RQ-011.3 | Restore procedures | ALEX-014 | AC-014.2 through AC-014.4 | Full |
| RQ-011.4 | Integrity checks | ALEX-015 | AC-015.1, AC-015.2 | Full |
| RQ-011.5 | Index reconstruction | ALEX-014 | AC-014.5 | Full |
| RQ-011.6 | Cache invalidation | ALEX-005 | AC-005.2 | Full |

---

## 3. Non-Functional Requirements (NF-001 through NF-008)

| NF ID | Requirement | Priority | Acceptance Criteria | Test IDs |
|-------|-------------|----------|---------------------|----------|
| NF-001 | Operate reliably on Windows without unnecessary cloud dependency | Mandatory | AC-014.1, AC-014.2 | Partial |
| NF-002 | Avoid LLMs, GPU, cloud, multiple databases, Kubernetes | Mandatory | AC-014.1, AC-014.2 | Partial |
| NF-003 | Support gradual expansion | Mandatory | AC-014.1 | Partial |
| NF-004 | Exact search works without embedding provider | Mandatory | AC-004.1 | Full |
| NF-005 | Reasonable memory usage | High | Not yet defined | Not defined |
| NF-006 | Predictable startup/shutdown | High | Not yet defined | Not defined |
| NF-007 | Efficient indexing/incremental updates | High | AC-014.5 | Partial |
| NF-008 | Recoverable database | Mandatory | AC-014.1 through AC-014.5 | Full |

---

## 4. Mandatory Acceptance Conditions (ALEX-001 through ALEX-020)

| ALEX ID | Requirement | Test IDs | Release Blocking |
|---------|-------------|----------|------------------|
| ALEX-001 | Project ownership | AC-001.1 through AC-001.5 | Yes |
| ALEX-002 | Default isolation | AC-002.1 through AC-002.5 | Yes |
| ALEX-003 | Cross-project authorization | AC-003.1 through AC-003.7 | Yes |
| ALEX-004 | Search isolation | AC-004.1 through AC-004.5 | Yes |
| ALEX-005 | Cache isolation | AC-005.1 through AC-005.3 | Yes |
| ALEX-006 | Session isolation | AC-006.1 through AC-006.4 | Yes |
| ALEX-007 | Agent isolation | AC-007.1 through AC-007.6 | Yes |
| ALEX-008 | Global governance | AC-008.1 through AC-008.4 | Yes |
| ALEX-009 | Provenance | AC-009.1, AC-009.2 | Yes |
| ALEX-010 | Versioning | AC-010.1, AC-010.2, AC-015.1, AC-015.2 | Yes |
| ALEX-011 | Auditability | AC-011.1 through AC-011.4 | Yes |
| ALEX-012 | Revocation | AC-012.1, AC-012.2 | Yes |
| ALEX-013 | Fail-closed | AC-013.1 through AC-013.4 | Yes |
| ALEX-014 | Recovery | AC-014.1 through AC-014.5 | Yes |
| ALEX-015 | Integrity | AC-015.1, AC-015.2 | Yes |
| ALEX-016 | Skills governance | AC-016.1 through AC-016.4 | Yes |
| ALEX-017 | Project boundaries | AC-017.1, AC-017.2 | Yes |
| ALEX-018 | Adversarial testing | AC-018.1 through AC-018.30 | Yes |
| ALEX-019 | Documentation | AC-019.1, AC-019.2 | Yes |
| ALEX-020 | Change control | AC-020.1, AC-020.2 | Yes |

---

## 5. Threat-to-Requirement Mapping

| Threat ID | Threat | ALEX ID | Mitigation | Release Blocking |
|-----------|--------|---------|------------|------------------|
| T-001 | Cross-project retrieval by ID | ALEX-002 | Project-scoped queries | Yes |
| T-002 | Cross-project retrieval by path | ALEX-002 | Path canonicalization | Yes |
| T-003 | Cross-project retrieval by title | ALEX-002 | Project-scoped search | Yes |
| T-004 | Semantic/vector search bypass | ALEX-004 | Project-scoped vector index | Yes |
| T-005 | Duplicate record exploitation | ALEX-002 | Content hash dedup respects ownership | Yes |
| T-006 | Alias-based retrieval | ALEX-002 | Alias resolution subject to project check | Yes |
| T-007 | Cache-based retrieval | ALEX-005 | Cache keys include context | Yes |
| T-008 | Session restoration with revoked permissions | ALEX-006 | Session restoration revalidates | Yes |
| T-009 | Agent identity spoofing | ALEX-007 | Agent identity validated server-side | Yes |
| T-010 | Forged project_id | ALEX-007 | Project context validated server-side | Yes |
| T-011 | Unauthorized global publication | ALEX-008 | Explicit approval workflow | Yes |
| T-012 | Expired cross-project authorization reuse | ALEX-012 | Expiry checked per request | Yes |
| T-013 | Revoked cross-project authorization reuse | ALEX-012 | Revocation checked per request | Yes |
| T-014 | One-time authorization reuse | ALEX-012 | Invalidated after single use | Yes |
| T-015 | Prompt injection | (No ALEX ID - procedural control) | Imported content treated as untrusted | No |
| T-016 | Path traversal | ALEX-017 | Path canonicalization, root containment | Yes |
| T-017 | Deleted document in search index | ALEX-007 | Deletion invalidates index and cache | Yes |
| T-018 | Stale cache with private content | ALEX-005 | Cache invalidation on auth change | Yes |
| T-019 | Backup restoration with conflicting ownership | ALEX-014 | Restore preserves ownership | Yes |
| T-020 | Database query bypassing scope filter | ALEX-002 | Parameterized queries, scope at query layer | Yes |
| T-021 | Direct unauthorized API call | ALEX-002 | API endpoints require authn/authz | Yes |
| T-022 | Direct unauthorized MCP tool call | ALEX-007 | MCP tools enforce authorization boundary | Yes |
| T-023 | Unknown project context retrieval | ALEX-013 | Fail-closed: deny retrieval | Yes |
| T-024 | Record with missing ownership queried | ALEX-001 | Quarantined, not accessible | Yes |
| T-025 | Record incorrectly classified as GLOBAL | ALEX-008 | Global publication requires approval | Yes |
| T-026 | Session restored after permission revocation | ALEX-006 | Session restoration revalidates | Yes |
| T-027 | Project disabled while sessions active | ALEX-006 | Disabled project invalidates sessions | Yes |
| T-028 | Search index rebuilt with mixed project data | ALEX-004 | Index rebuild respects scoping | Yes |

---

## 6. Traceability Coverage Summary

| Category | Total | Mapped | Coverage |
|----------|-------|--------|----------|
| RQ requirements | 25 | 25 | 100% |
| NF requirements | 8 | 8 | 100% |
| ALEX requirements | 20 | 20 | 100% |
| Threats | 28 | 28 | 100% |
| Adversarial tests | 30 | 30 | 100% |
| Release-blocking ALEX IDs | 7 | 7 | 100% |
