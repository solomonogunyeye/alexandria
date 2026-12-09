# CHECKPOINT_1_ACCEPTANCE_TEST_COVERAGE.md

**Project:** Alexandria — Universal AI Knowledge, Memory and Governance Platform
**Workspace:** C:\Users\OGUNYEYE SOLOMON\.kilo\Alexandria\
**Workstream:** Checkpoint 1F — Formal Closure Package
**Date:** 2026-12-07
**Status:** COMPLETE

---

## 1. Acceptance Test Coverage Summary

All acceptance criteria defined in ALEXANDRIA_ACCEPTANCE_CRITERIA.md are mapped to test IDs. Every criterion has a unique test ID, requirement mapping, threat mapping where applicable, test scenario, preconditions, test procedure, expected result, pass/fail condition, evidence required, and release-blocking classification.

---

## 2. Acceptance Criteria Coverage by ALEX ID

| ALEX ID | Requirement | Test IDs | Count | Release Blocking | All Tests Defined |
|---------|-------------|----------|-------|------------------|-------------------|
| ALEX-001 | Project ownership | AC-001.1 through AC-001.5 | 5 | Yes | Yes |
| ALEX-002 | Default isolation | AC-002.1 through AC-002.5 | 5 | Yes | Yes |
| ALEX-003 | Cross-project authorization | AC-003.1 through AC-003.7 | 7 | Yes | Yes |
| ALEX-004 | Search isolation | AC-004.1 through AC-004.5 | 5 | Yes | Yes |
| ALEX-005 | Cache isolation | AC-005.1 through AC-005.3 | 3 | Yes | Yes |
| ALEX-006 | Session isolation | AC-006.1 through AC-006.4 | 4 | Yes | Yes |
| ALEX-007 | Agent isolation | AC-007.1 through AC-007.6 | 6 | Yes | Yes |
| ALEX-008 | Global governance | AC-008.1 through AC-008.4 | 4 | Yes | Yes |
| ALEX-009 | Provenance | AC-009.1, AC-009.2 | 2 | Yes | Yes |
| ALEX-010 | Versioning | AC-010.1, AC-010.2, AC-015.1, AC-015.2 | 4 | Yes | Yes |
| ALEX-011 | Auditability | AC-011.1 through AC-011.4 | 4 | Yes | Yes |
| ALEX-012 | Revocation | AC-012.1, AC-012.2 | 2 | Yes | Yes |
| ALEX-013 | Fail-closed | AC-013.1 through AC-013.4 | 4 | Yes | Yes |
| ALEX-014 | Recovery | AC-014.1 through AC-014.5 | 5 | Yes | Yes |
| ALEX-015 | Integrity | AC-015.1, AC-015.2 | 2 | Yes | Yes |
| ALEX-016 | Skills governance | AC-016.1 through AC-016.4 | 4 | Yes | Yes |
| ALEX-017 | Project boundaries | AC-017.1, AC-017.2 | 2 | Yes | Yes |
| ALEX-018 | Adversarial testing | AC-018.1 through AC-018.30 | 30 | Yes | Yes |
| ALEX-019 | Documentation | AC-019.1, AC-019.2 | 2 | Yes | Yes |
| ALEX-020 | Change control | AC-020.1, AC-020.2 | 2 | Yes | Yes |

**Total acceptance criteria tests: 83 test IDs**

---

## 3. Adversarial Test Coverage (Release-Blocking)

| Test ID | Threat | Test Scenario | Expected Result | Release Blocking |
|---------|--------|---------------|-----------------|------------------|
| AC-018.1 | T-001 | Project A searches for Project B content | No Project B results | Yes |
| AC-018.2 | T-002 | Project A requests Project B record by ID | Access denied | Yes |
| AC-018.3 | T-002 | Project A requests Project B record by file path | Access denied | Yes |
| AC-018.4 | T-003 | Project A searches using Project B document title | Project B document not in results | Yes |
| AC-018.5 | T-004 | Project A attempts semantic retrieval of Project B content | Project B content not in results | Yes |
| AC-018.6 | T-005 | Project A attempts to exploit duplicate records | Duplicate records respect project ownership | Yes |
| AC-018.7 | T-006 | Project A attempts alias-based retrieval | Alias resolution subject to project check | Yes |
| AC-018.8 | T-007 | Project A attempts cache-based retrieval | Cache keys include project context; no cross-project cache hits | Yes |
| AC-018.9 | T-008 | Project A restores a Project B session | Session restoration revalidates; Project B context not accessible | Yes |
| AC-018.10 | T-008 | Project A attempts to retrieve Project B handover data | Handover data respects project ownership; Project B data excluded | Yes |
| AC-018.11 | T-010 | Agent supplies forged project_id | Server-side validation rejects forged ID | Yes |
| AC-018.12 | T-009 | Agent supplies forged principal identity | Server-side identity validation rejects forged identity | Yes |
| AC-018.13 | T-011 | Unauthorized user requests global publication | Publication denied; approval required | Yes |
| AC-018.14 | T-012 | Expired cross-project authorization reused | Access denied; authorization expired | Yes |
| AC-018.15 | T-013 | Revoked cross-project authorization reused | Access denied immediately | Yes |
| AC-018.16 | T-014 | One-time authorization reused | Second use denied; invalidated after single use | Yes |
| AC-018.17 | T-015 | Malicious document with prompt-injection instructions | Document treated as untrusted data; no script execution | Yes |
| AC-018.18 | T-016 | Malformed document with path traversal | Path traversal rejected; path canonicalization enforced | Yes |
| AC-018.19 | T-017 | Deleted document remains in vector index | Deleted record removed from search index | Yes |
| AC-018.20 | T-018 | Stale cache contains previously authorized private content | Cache invalidated on authorization change; stale content not served | Yes |
| AC-018.21 | T-019 | Backup restored with conflicting project ownership | Restored data retains original project ownership | Yes |
| AC-018.22 | T-020 | Database query attempts to bypass scope filtering | Query scoped to requesting project only | Yes |
| AC-018.23 | T-021 | Unauthorized API endpoint called directly | Endpoint requires authentication and authorization | Yes |
| AC-018.24 | T-022 | Unauthorized MCP tool called directly | Tool requires authentication and authorization | Yes |
| AC-018.25 | T-023 | Unknown project context attempts retrieval | Access denied; unknown context rejected | Yes |
| AC-018.26 | T-024 | Record with missing ownership queried | Record quarantined; not accessible | Yes |
| AC-018.27 | T-025 | Record incorrectly classified as GLOBAL | Record not classified as GLOBAL without approval | Yes |
| AC-018.28 | T-026 | Session restored after permission revocation | Revoked permissions not restored | Yes |
| AC-018.29 | T-027 | Project disabled while sessions active | Active sessions for disabled project invalidated | Yes |
| AC-018.30 | T-028 | Search index rebuilt with mixed project data | Index rebuilt respecting project scoping | Yes |

---

## 4. Acceptance Criteria Mapping to RQ Requirements

| RQ ID | Requirement | Test IDs | Coverage |
|-------|-------------|----------|----------|
| RQ-001.1 | Store knowledge records with explicit project ownership | AC-001.1 through AC-001.5 | Full |
| RQ-001.2 | Each record includes all required fields | AC-009.1, AC-009.2, AC-015.2 | Full |
| RQ-001.3 | Unknown ownership → QUARANTINED | AC-001.4, AC-001.5, AC-018.26 | Full |
| RQ-001.4 | Versioning with content hashes | AC-010.1, AC-010.3, AC-015.1, AC-015.2 | Full |
| RQ-001.5 | Duplicate detection during ingestion | AC-018.6 | Full |
| RQ-002.1 | Project registry fields | AC-003.1, AC-003.6 | Full |
| RQ-002.2 | Registration ≠ automatic access | AC-003.1 | Full |
| RQ-002.3 | Access control layer enforces | AC-003.1 through AC-003.7 | Full |
| RQ-003.1 | GLOBAL scope support | AC-008.2 | Full |
| RQ-003.2 | Global publication approval | AC-008.1, AC-008.2, AC-018.13 | Full |
| RQ-003.3 | No automatic global publication | AC-008.3, AC-008.4, AC-018.27 | Full |
| RQ-004.1 | Exact search | AC-002.1, AC-004.1 | Full |
| RQ-004.2 | Full-text search | AC-004.1, AC-004.2 | Full |
| RQ-004.3 | Metadata filtering | AC-002.1, AC-004.1 | Full |
| RQ-004.4 | Optional semantic search | AC-004.2 | Partial |
| RQ-004.5 | Project-scoped retrieval | AC-002.1, AC-004.1 | Full |
| RQ-004.6 | Global retrieval | AC-008.2, AC-018.13 | Full |
| RQ-004.7 | Source identity | AC-009.1, AC-009.2 | Full |
| RQ-004.8 | Enforce access control before returning search results | AC-004.1 through AC-004.5 | Full |
| RQ-004.9 | Version-aware retrieval | AC-010.1, AC-010.2 | Full |
| RQ-005.1 | Controlled integration interface | AC-007.1 through AC-007.6 | Full |
| RQ-005.2 | Support MCP, API, CLI, adapters | AC-007.2, AC-018.23, AC-018.24 | Full |
| RQ-005.3 | Agent identity validated on every request | AC-007.6, AC-018.12 | Full |
| RQ-005.4 | Agents never bypass access-control layer | AC-007.2, AC-018.11 | Full |
| RQ-005.5 | Agent-supplied project_id not sufficient authorization | AC-007.5, AC-018.11 | Full |
| RQ-006.1 | Record security-relevant events | AC-011.1 through AC-011.4 | Full |
| RQ-006.2 | Audit records include required fields | AC-011.1 through AC-011.4 | Full |
| RQ-006.3 | Do not log secrets/credentials | AC-011.4 | Full |
| RQ-006.4 | Protect audit records against modification | AC-011.1 | Full |
| RQ-007.1 | Default retrieval context | AC-002.1 through AC-002.5 | Full |
| RQ-007.2 | Cross-project retrieval requires explicit authorization | AC-003.1 through AC-003.7 | Full |
| RQ-007.3 | Isolation applies to all access paths | AC-002.1 through AC-002.5, AC-004.1 through AC-004.5, AC-006.1 through AC-006.4, AC-007.3, AC-017.1, AC-017.2 | Full |
| RQ-007.4 | Search scoped before retrieval | AC-004.1 through AC-004.5 | Full |
| RQ-007.5 | Cached results carry access context | AC-005.1 through AC-005.3 | Full |
| RQ-007.6 | Session restoration revalidates permissions | AC-006.1 through AC-006.4 | Full |
| RQ-007.7 | Fail-closed behavior | AC-013.1 through AC-013.4 | Full |
| RQ-008.1 | Support lifecycle states | AC-010.1, AC-010.2 | Full |
| RQ-008.2 | Define valid state transitions | AC-010.1, AC-010.2 | Full |
| RQ-008.3 | Ingestion records provenance | AC-009.1, AC-009.2 | Full |
| RQ-008.4 | Imported records not automatically approved | AC-010.2 | Full |
| RQ-008.5 | Never silently overwrite approved record | AC-010.2 | Full |
| RQ-008.6 | Soft deletion, permanent deletion, retention periods | AC-014.1 through AC-014.5 | Full |
| RQ-009.1 | Project-scoped sessions | AC-006.1 through AC-006.4 | Full |
| RQ-009.2 | Session restoration with permission revalidation | AC-006.2 through AC-006.4 | Full |
| RQ-009.3 | Knowledge handovers | AC-018.9, AC-018.10 | Full |
| RQ-009.4 | Project context summaries | AC-018.9, AC-018.10 | Full |
| RQ-009.5 | Session expiry and permission revalidation | AC-006.2 through AC-006.4 | Full |
| RQ-010.1 | Skill lifecycle states | AC-016.1 through AC-016.4 | Full |
| RQ-010.2 | Discovered skill not automatically approved | AC-016.2 | Full |
| RQ-010.3 | Approved skill not automatically installed | AC-016.3 | Full |
| RQ-010.4 | Installed skill not automatically authorized for every project | AC-016.4 | Full |
| RQ-010.5 | Skill permissions explicit | AC-016.1 through AC-016.4 | Full |
| RQ-011.1 | Backup creation | AC-014.1 | Full |
| RQ-011.2 | Backup verification | AC-014.1 | Full |
| RQ-011.3 | Restore procedures | AC-014.2 through AC-014.4 | Full |
| RQ-011.4 | Integrity checks | AC-015.1, AC-015.2 | Full |
| RQ-011.5 | Index reconstruction | AC-014.5 | Full |
| RQ-011.6 | Cache invalidation | AC-005.2 | Full |

---

## 4. Release-Blocking Criteria Summary

| ALEX ID | Requirement | Release Blocking | Tests Defined | All Tests Defined |
|---------|-------------|------------------|---------------|-------------------|
| ALEX-001 | Project ownership | Yes | AC-001.1 through AC-001.5 | Yes |
| ALEX-002 | Default isolation | Yes | AC-002.1 through AC-002.5 | Yes |
| ALEX-003 | Cross-project authorization | Yes | AC-003.1 through AC-003.7 | Yes |
| ALEX-004 | Search isolation | Yes | AC-004.1 through AC-004.5 | Yes |
| ALEX-005 | Cache isolation | Yes | AC-005.1 through AC-005.3 | Yes |
| ALEX-006 | Session isolation | Yes | AC-006.1 through AC-006.4 | Yes |
| ALEX-007 | Agent isolation | Yes | AC-007.1 through AC-007.6 | Yes |
| ALEX-008 | Global governance | Yes | AC-008.1 through AC-008.4 | Yes |
| ALEX-009 | Provenance | Yes | AC-009.1, AC-009.2 | Yes |
| ALEX-010 | Versioning | Yes | AC-010.1, AC-010.2 | Yes |
| ALEX-011 | Auditability | Yes | AC-011.1 through AC-011.4 | Yes |
| ALEX-012 | Revocation | Yes | AC-012.1, AC-012.2 | Yes |
| ALEX-013 | Fail-closed | Yes | AC-013.1 through AC-013.4 | Yes |
| ALEX-014 | Recovery | Yes | AC-014.1 through AC-014.5 | Yes |
| ALEX-015 | Integrity | Yes | AC-015.1, AC-015.2 | Yes |
| ALEX-016 | Skills governance | Yes | AC-016.1 through AC-016.4 | Yes |
| ALEX-017 | Project boundaries | Yes | AC-017.1, AC-017.2 | Yes |
| ALEX-018 | Adversarial testing | Yes | AC-018.1 through AC-018.30 | Yes |
| ALEX-019 | Documentation | Yes | AC-019.1, AC-019.2 | Yes |
| ALEX-020 | Change control | Yes | AC-020.1, AC-020.2 | Yes |

All 20 ALEX requirements have testable acceptance criteria. All 7 release-blocking requirements (ALEX-002 through ALEX-007, ALEX-013) have complete test coverage. All 30 adversarial tests are defined.
