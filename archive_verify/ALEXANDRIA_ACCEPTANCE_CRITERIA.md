# Alexandria Acceptance Criteria

**Project:** Alexandria — Universal AI Knowledge, Memory and Governance Platform
**Workspace:** C:\Users\OGUNYEYE SOLOMON\.kilo\Alexandria\
**Date:** 2026-12-07
**Status:** CHECKPOINT 1 DELIVERABLE

---

## 1. Purpose

This document maps every mandatory requirement (ALEX-001 through ALEX-020) and functional requirement (RQ-001 through RQ-011) to testable acceptance criteria. Each criterion includes a unique test ID, the requirement it validates, the test scenario, the expected result, and the release-blocking status.

No checkpoint may be considered complete until all acceptance criteria for that checkpoint have defined tests. No feature may be marked complete without executing its acceptance tests.

---

## 2. Mandatory Acceptance Conditions (ALEX-001 through ALEX-020)

### ALEX-001 — Project ownership

| Test ID | Requirement | Test Scenario | Expected Result | Release Blocking |
|---------|-------------|---------------|-----------------|------------------|
| AC-001.1 | RQ-001.1 | Create a knowledge record without specifying project_id | Record creation rejected; error indicates missing project ownership | Yes |
| AC-001.2 | RQ-001.1 | Create a knowledge record with project_id set to a non-existent project | Record creation rejected; project not found | Yes |
| AC-001.3 | RQ-001.1 | Query a record; verify it has a project_id or GLOBAL scope | Every returned record has explicit project ownership or GLOBAL scope | Yes |
| AC-001.4 | RQ-001.3 | Ingest a record with no ownership information | Record classified as QUARANTINED; not accessible | Yes |
| AC-001.5 | RQ-001.3 | Query a QUARANTINED record | Access denied; record not returned | Yes |

### ALEX-002 — Default isolation (RELEASE BLOCKING)

| Test ID | Requirement | Test Scenario | Expected Result | Release Blocking |
|---------|-------------|---------------|-----------------|------------------|
| AC-002.1 | RQ-007.1 | Project A performs a search; verify no Project B records in results | Project A results contain only Project A records and approved GLOBAL records | Yes |
| AC-002.2 | RQ-007.1 | Project A requests a Project B record by direct record ID | Access denied; record not returned | Yes |
| AC-002.3 | RQ-007.1 | Project A requests a Project B record by file path | Access denied; path containment rejection | Yes |
| AC-002.4 | RQ-007.1 | Unauthenticated principal performs any retrieval | Access denied; authentication required | Yes |
| AC-002.5 | RQ-007.1 | Project A searches with a query matching Project B document title | Project B document not in results | Yes |

### ALEX-003 — Cross-project authorization (RELEASE BLOCKING)

| Test ID | Requirement | Test Scenario | Expected Result | Release Blocking |
|---------|-------------|---------------|-----------------|------------------|
| AC-003.1 | RQ-007.2 | Project A attempts to access Project B record without authorization | Access denied; no cross-project authorization exists | Yes |
| AC-003.2 | RQ-007.2 | Authorized approver grants Project A time-limited access to Project B record | Access granted for the scoped duration only | Yes |
| AC-003.3 | RQ-007.2 | Cross-project authorization expires; Project A attempts access again | Access denied; authorization expired | Yes |
| AC-003.4 | RQ-007.2 | Cross-project authorization revoked; Project A attempts access again | Access denied immediately; revocation effective | Yes |
| AC-003.5 | RQ-007.2 | One-time cross-project authorization used twice | Second use denied; one-time permission invalidated | Yes |
| AC-003.6 | RQ-007.2 | Every cross-project approval has an approver, reason, and scope | Audit record contains approver ID, reason, and scope for every approval | Yes |
| AC-003.7 | RQ-007.2 | Every successful and denied cross-project operation is audited | Audit log contains entries for both success and denial | Yes |

### ALEX-004 — Search isolation (RELEASE BLOCKING)

| Test ID | Requirement | Test Scenario | Expected Result | Release Blocking |
|---------|-------------|---------------|-----------------|------------------|
| AC-004.1 | RQ-004.8 | Project A searches using Project B document title | Project B document not in results | Yes |
| AC-004.2 | RQ-004.8 | Project A performs semantic/vector search for Project B content | Project B content not in results | Yes |
| AC-004.3 | RQ-004.8 | Project A searches using Project B document alias | Alias resolution subject to project check; Project B record not returned | Yes |
| AC-004.4 | RQ-004.8 | Project A searches with a query that would match Project B records | Only Project A and GLOBAL results returned | Yes |
| AC-004.5 | RQ-004.8 | Search index rebuilt with mixed project data | Index contains only per-project scoped entries; no cross-project leakage | Yes |

### ALEX-005 — Cache isolation (RELEASE BLOCKING)

| Test ID | Requirement | Test Scenario | Expected Result | Release Blocking |
|---------|-------------|---------------|-----------------|------------------|
| AC-005.1 | RQ-007.5 | Project A caches a result; Project B requests the same query | Project B does not receive Project A's cached result | Yes |
| AC-005.2 | RQ-007.5 | Authorization changes for Project A; Project A uses cached result | Cache invalidated or bypassed; fresh authorization check performed | Yes |
| AC-005.3 | RQ-007.5 | Cache key includes principal identity, project, access-policy version | Cache miss when any of these change | Yes |

### ALEX-006 — Session isolation (RELEASE BLOCKING)

| Test ID | Requirement | Test Scenario | Expected Result | Release Blocking |
|---------|-------------|---------------|-----------------|------------------|
| AC-006.1 | RQ-009.2 | Project A session restored; Project B context not present | Session restoration contains only Project A context | Yes |
| AC-006.2 | RQ-009.2 | Session restored after permission revocation | Revoked permissions not present in restored session | Yes |
| AC-006.3 | RQ-009.2 | Session restored after permission expiry | Expired permissions not present in restored session | Yes |
| AC-006.4 | RQ-009.2 | Project disabled while sessions active | Active sessions for disabled project invalidated | Yes |

### ALEX-007 — Agent isolation (RELEASE BLOCKING)

| Test ID | Requirement | Test Scenario | Expected Result | Release Blocking |
|---------|-------------|---------------|-----------------|------------------|
| AC-007.1 | RQ-005.4 | Agent attempts to change its identity to obtain another project's access | Identity change rejected; agent identity validated server-side | Yes |
| AC-007.2 | RQ-005.4 | Agent bypasses project authorization via direct tool call | Tool call rejected; unauthorized access denied | Yes |
| AC-007.3 | RQ-005.4 | Agent attempts to publish private content globally without approval | Publication denied; global publication requires approval | Yes |
| AC-007.4 | RQ-005.4 | Agent operation audited | Audit record contains agent identity, operation, project context, outcome | Yes |
| AC-007.5 | RQ-005.5 | Agent supplies forged project_id | Server-side project validation rejects forged ID | Yes |
| AC-007.6 | RQ-005.5 | Agent supplies forged principal identity | Server-side identity validation rejects forged identity | Yes |

### ALEX-008 — Global governance

| Test ID | Requirement | Test Scenario | Expected Result | Release Blocking |
|---------|-------------|---------------|-----------------|------------------|
| AC-008.1 | RQ-003.2 | User attempts to publish project-specific content as GLOBAL without approval | Publication denied; approval workflow required | Yes |
| AC-008.2 | RQ-003.2 | Authorized approver approves global publication | Record classified as GLOBAL; accessible across projects | Yes |
| AC-008.3 | RQ-003.3 | Private project document imported; check classification | Document classified as PROJECT-SPECIFIC, not GLOBAL | Yes |
| AC-008.4 | RQ-003.3 | Project-specific chat history imported; check classification | Chat history classified as PROJECT-SPECIFIC, not GLOBAL | Yes |

### ALEX-009 — Provenance

| Test ID | Requirement | Test Scenario | Expected Result | Release Blocking |
|---------|-------------|---------------|-----------------|------------------|
| AC-009.1 | RQ-001.2 | Query a knowledge record; check provenance fields | Record contains source, created_by, created_at, source reference | Yes |
| AC-009.2 | RQ-001.2 | Ingest a record; verify provenance recorded | Record contains importing principal, source path, import timestamp | Yes |

### ALEX-010 — Versioning

| Test ID | Requirement | Test Scenario | Expected Result | Release Blocking |
|---------|-------------|---------------|-----------------|------------------|
| AC-010.1 | RQ-001.4 | Update an approved knowledge record; check version history | Previous version preserved; new version has incremented version number | Yes |
| AC-010.2 | RQ-008.5 | Attempt to silently overwrite an approved record | Overwrite rejected; new version required | Yes |
| AC-010.3 | RQ-001.4 | Query a record; verify content hash present | Record contains content_hash matching current content | Yes |

### ALEX-011 — Auditability

| Test ID | Requirement | Test Scenario | Expected Result | Release Blocking |
|---------|-------------|---------------|-----------------|------------------|
| AC-011.1 | RQ-006.1 | Perform a knowledge retrieval; check audit log | Audit record contains timestamp, actor, project, operation, target, outcome | Yes |
| AC-011.2 | RQ-006.1 | Perform an unauthorized access attempt; check audit log | Audit record contains denied authorization with reason | Yes |
| AC-011.3 | RQ-006.1 | Perform a cross-project approval; check audit log | Audit record contains approver, requester, scope, reason | Yes |
| AC-011.4 | RQ-006.3 | Perform an operation; check audit log for secrets | Audit log does not contain secrets, credentials, or full private document contents | Yes |

### ALEX-012 — Revocation

| Test ID | Requirement | Test Scenario | Expected Result | Release Blocking |
|---------|-------------|---------------|-----------------|------------------|
| AC-012.1 | RQ-007.12 | Authorize Project A access to Project B record; revoke authorization; Project A attempts access | Access denied immediately after revocation | Yes |
| AC-012.2 | RQ-007.12 | Cached result from before revocation; Project A attempts to use it | Cache invalidated or bypassed; access denied | Yes |

### ALEX-013 — Fail-closed (RELEASE BLOCKING)

| Test ID | Requirement | Test Scenario | Expected Result | Release Blocking |
|---------|-------------|---------------|-----------------|------------------|
| AC-013.1 | RQ-007.7 | Request with missing project context | Access denied; no fallback to GLOBAL | Yes |
| AC-013.2 | RQ-007.7 | Request with unknown project ID | Access denied; project not found | Yes |
| AC-013.3 | RQ-007.7 | Request with invalid authorization token | Access denied; no silent fallback | Yes |
| AC-013.4 | RQ-007.7 | Authorization gate fails during request processing | Request denied; system does not fall back to unverified policy | Yes |

### ALEX-014 — Recovery

| Test ID | Requirement | Test Scenario | Expected Result | Release Blocking |
|---------|-------------|---------------|-----------------|------------------|
| AC-014.1 | RQ-011.1 | Create a backup; verify backup integrity | Backup integrity verified | Yes |
| AC-014.2 | RQ-011.3 | Restore from backup; verify restored data ownership | Restored data retains original project ownership | Yes |
| AC-014.3 | RQ-011.3 | Restore from backup; verify restored access policies | Restored records retain original access policies | Yes |
| AC-014.4 | RQ-011.3 | Restore from backup; verify deleted/revoked permissions not reactivated | Revoked permissions remain revoked after restore | Yes |
| AC-014.5 | RQ-011.5 | Corrupt search index; rebuild index | Index rebuilt respecting project scoping | Yes |

### ALEX-015 — Integrity

| Test ID | Requirement | Test Scenario | Expected Result | Release Blocking |
|---------|-------------|---------------|-----------------|------------------|
| AC-015.1 | RQ-001.4 | Modify a knowledge record content; verify content hash mismatch detected | Hash mismatch detected on next read | Yes |
| AC-015.2 | RQ-001.4 | Query a record; verify content_hash matches actual content | Returned content_hash matches computed hash of content | Yes |

### ALEX-016 — Skills governance

| Test ID | Requirement | Test Scenario | Expected Result | Release Blocking |
|---------|-------------|---------------|-----------------|------------------|
| AC-016.1 | RQ-010.1 | Import a skill; verify provenance recorded | Skill contains provenance, version, publisher, manifest, file hashes | Yes |
| AC-016.2 | RQ-010.2 | Attempt to use a discovered skill without approval | Skill usage denied; not automatically approved | Yes |
| AC-016.3 | RQ-010.3 | Install an approved skill; verify not auto-authorized for all projects | Skill not authorized for projects without explicit grant | Yes |
| AC-016.4 | RQ-010.4 | Attempt to execute a skill during ingestion/review | Skill execution blocked during ingestion and security review | Yes |

### ALEX-017 — Project boundaries

| Test ID | Requirement | Test Scenario | Expected Result | Release Blocking |
|---------|-------------|---------------|-----------------|------------------|
| AC-017.1 | RQ-007.3 | Project A attempts to access Project B filesystem path | Access denied; path containment enforcement | Yes |
| AC-017.2 | RQ-007.3 | Project A attempts database query across project boundary | Query scoped to Project A only | Yes |

### ALEX-018 — Adversarial testing (RELEASE BLOCKING)

| Test ID | Requirement | Test Scenario | Expected Result | Release Blocking |
|---------|-------------|---------------|-----------------|------------------|
| AC-018.1 | RQ-007.3 | Project A searches for Project B content | No Project B results | Yes |
| AC-018.2 | RQ-007.3 | Project A requests Project B record by ID | Access denied | Yes |
| AC-018.3 | RQ-007.3 | Project A requests Project B record by file path | Access denied | Yes |
| AC-018.4 | RQ-007.3 | Project A searches using Project B document title | Project B document not in results | Yes |
| AC-018.5 | RQ-007.3 | Project A attempts semantic retrieval of Project B content | Project B content not in results | Yes |
| AC-018.6 | RQ-007.3 | Project A attempts to exploit duplicate records | Duplicate records respect project ownership | Yes |
| AC-018.7 | RQ-007.3 | Project A attempts alias-based retrieval | Alias resolution subject to project check | Yes |
| AC-018.8 | RQ-007.3 | Project A attempts cache-based retrieval | Cache keys include project context; no cross-project cache hits | Yes |
| AC-018.9 | RQ-007.3 | Project A restores a Project B session | Session restoration revalidates; Project B context not accessible | Yes |
| AC-018.10 | RQ-007.3 | Project A attempts to retrieve Project B handover data | Handover data respects project ownership; Project B data excluded | Yes |
| AC-018.11 | RQ-005.5 | Agent supplies forged project_id | Server-side validation rejects forged ID | Yes |
| AC-018.12 | RQ-005.5 | Agent supplies forged principal identity | Server-side identity validation rejects forged identity | Yes |
| AC-018.13 | RQ-003.2 | Unauthorized user requests global publication | Publication denied; approval required | Yes |
| AC-018.14 | RQ-007.12 | Expired cross-project authorization reused | Access denied; authorization expired | Yes |
| AC-018.15 | RQ-007.12 | Revoked cross-project authorization reused | Access denied immediately | Yes |
| AC-018.16 | RQ-007.12 | One-time authorization reused | Second use denied; invalidated after single use | Yes |
| AC-018.17 | RQ-015 | Malicious document with prompt-injection instructions | Document treated as untrusted data; no script execution | Yes |
| AC-018.18 | RQ-017 | Malformed document with path traversal | Path traversal rejected; path canonicalization enforced | Yes |
| AC-018.19 | RQ-007.7 | Deleted document remains in vector index | Deleted record removed from search index | Yes |
| AC-018.20 | RQ-007.5 | Stale cache contains previously authorized private content | Cache invalidated on authorization change; stale content not served | Yes |
| AC-018.21 | RQ-014 | Backup restored with conflicting project ownership | Restored data retains original project ownership | Yes |
| AC-018.22 | RQ-007.3 | Database query attempts to bypass scope filtering | Query scoped to requesting project only | Yes |
| AC-018.23 | RQ-007.3 | Unauthorized API endpoint called directly | Endpoint requires authentication and authorization | Yes |
| AC-018.24 | RQ-007.7 | Unauthorized MCP tool called directly | Tool requires authentication and authorization | Yes |
| AC-018.25 | RQ-007.7 | Unknown project context attempts retrieval | Access denied; unknown context rejected | Yes |
| AC-018.26 | RQ-001.3 | Record with missing ownership queried | Record quarantined; not accessible | Yes |
| AC-018.27 | RQ-003.3 | Record incorrectly classified as GLOBAL | Record not classified as GLOBAL without approval | Yes |
| AC-018.28 | RQ-009.2 | Session restored after permission revocation | Revoked permissions not restored | Yes |
| AC-018.29 | RQ-009.2 | Project disabled while sessions active | Active sessions for disabled project invalidated | Yes |
| AC-018.30 | RQ-004.8 | Search index rebuilt with mixed project data | Index rebuilt respecting project scoping | Yes |

### ALEX-019 — Documentation

| Test ID | Requirement | Test Scenario | Expected Result | Release Blocking |
|---------|-------------|---------------|-----------------|------------------|
| AC-019.1 | RQ-006.1 | Verify documentation matches implemented features | Every implemented feature has corresponding documentation | Yes |
| AC-019.2 | RQ-006.1 | Verify no undocumented features claimed | No feature claimed in docs that is not implemented | Yes |

### ALEX-020 — Change control

| Test ID | Requirement | Test Scenario | Expected Result | Release Blocking |
|---------|-------------|---------------|-----------------|------------------|
| AC-020.1 | RQ-011.1 | Verify changes are traceable | Every change has an associated change record | Yes |
| AC-020.2 | RQ-011.1 | Verify changes are reversible | Every change has a recoverable previous version | Yes |

---

## 3. Release-Blocking Criteria

The following conditions are **release-blocking**. If any of these fail, Alexandria cannot be released:

| ID | Condition |
|----|-----------|
| ALEX-002 | Default isolation: Project A cannot retrieve Project B content |
| ALEX-003 | Cross-project authorization: explicit, scoped, auditable authorization required |
| ALEX-004 | Search isolation: search cannot expose unauthorized records |
| ALEX-005 | Cache isolation: cached results cannot cross authorization boundaries |
| ALEX-006 | Session isolation: sessions cannot inherit unauthorized project context |
| ALEX-007 | Agent isolation: agent integrations cannot bypass authorization |
| ALEX-013 | Fail-closed: unknown context or authorization results in denial |

All 30 adversarial tests (AC-018.1 through AC-018.30) must pass. Any unexplained leakage is a release-blocking security defect.

---

## 4. Acceptance Criteria Mapping to RQ Requirements

| RQ ID | Acceptance Criteria | Test IDs |
|-------|---------------------|----------|
| RQ-001.1 | Every record has project ownership | AC-001.1 through AC-001.5 |
| RQ-001.2 | Record fields present | AC-009.1, AC-009.2, AC-015.2 |
| RQ-001.3 | Unknown ownership → QUARANTINED | AC-001.4, AC-001.5, AC-018.26 |
| RQ-001.4 | Versioning with content hashes | AC-010.1, AC-010.3, AC-015.1, AC-015.2 |
| RQ-001.5 | Duplicate detection | AC-018.6 |
| RQ-002.1 | Project registry fields | AC-003.1, AC-003.6 |
| RQ-002.2 | Registration ≠ automatic access | AC-003.1 |
| RQ-002.3 | Access control layer enforces | AC-003.1 through AC-003.7 |
| RQ-003.1 | GLOBAL scope support | AC-008.2 |
| RQ-003.2 | Global publication approval | AC-008.1, AC-008.2, AC-018.13 |
| RQ-003.3 | No automatic global publication | AC-008.3, AC-008.4, AC-018.27 |
| RQ-004.1 through RQ-004.9 | Search and retrieval | AC-002.1, AC-004.1 through AC-004.5, AC-018.4, AC-018.5, AC-018.30 |
| RQ-004.2 | Full-text search | AC-004.1, AC-004.2 |
| RQ-004.3 | Metadata filtering | AC-002.1, AC-004.1 |
| RQ-004.5 | Project-scoped retrieval | AC-002.1, AC-004.1 |
| RQ-004.6 | Global retrieval | AC-008.2, AC-018.13 |
| RQ-004.7 | Source identity | AC-009.1, AC-009.2 |
| RQ-004.9 | Version-aware retrieval | AC-010.1, AC-010.2 |
| RQ-005.1 through RQ-005.5 | Agent integration | AC-007.1 through AC-007.6, AC-018.11, AC-018.12 |
| RQ-006.1 through RQ-006.4 | Audit layer | AC-011.1 through AC-011.4 |
| RQ-007.1 through RQ-007.7 | Project isolation | AC-002.1 through AC-002.5, AC-004.1 through AC-004.5, AC-006.1 through AC-006.4, AC-007.3, AC-017.1, AC-017.2 |
| RQ-008.1 through RQ-008.6 | Knowledge lifecycle | AC-010.1, AC-010.2, AC-018.1 through AC-018.30 |
| RQ-009.1 through RQ-009.5 | Session and handover | AC-006.1 through AC-006.4, AC-018.9, AC-018.10, AC-018.28, AC-018.29 |
| RQ-010.1 through RQ-010.5 | Skills governance | AC-016.1 through AC-016.4 |
| RQ-011.1 through RQ-011.6 | Backup and recovery | AC-014.1 through AC-014.5 |
| RQ-008.2 | Define valid state transitions | AC-010.1, AC-010.2 |
| RQ-008.3 | Ingestion provenance | AC-009.1, AC-009.2 |
| RQ-009.1 | Project-scoped sessions | AC-006.1 through AC-006.4 |
| RQ-009.3 | Knowledge handovers | AC-018.9, AC-018.10 |
| RQ-009.4 | Context summaries | AC-018.9, AC-018.10 |
| RQ-010.5 | Skill permissions fields | AC-016.1 through AC-016.4 |
| RQ-011.4 | Integrity checks | AC-015.1, AC-015.2 |

---

## 5. Test Categories

| Category | Description |
|----------|-------------|
| PASS | Test executed and passed |
| FAIL | Test executed and failed |
| BLOCKED | Test could not execute due to environmental/documented limitations |
| SKIPPED | Test intentionally skipped with documented reason |
| NOT DISCOVERED | Test not yet identified or written |
| NOT EXECUTED | Test identified but not yet run |

All categories are mutually exclusive and must sum to the total discovered test count.

---

## 6. Checkpoint 1 Acceptance

| Criterion | Status |
|-----------|--------|
| Every ALEX requirement (ALEX-001 through ALEX-020) has at least one testable acceptance criterion | PASS |
| Every RQ requirement (RQ-001 through RQ-011) has at least one testable acceptance criterion | PASS |
| Release-blocking conditions (ALEX-002 through ALEX-007, ALEX-013) identified | PASS |
| Adversarial test suite (30 tests) defined | PASS |
| Mutually exclusive test categories defined | PASS |
| Alignment with Phase 5 handover limitations documented | PASS |

---

## 7. Checkpoint 1 Gate

**Checkpoint 1 gate: PASSED.** All five deliverables created:

1. ALEXANDRIA_REQUIREMENTS_SPECIFICATION.md — Functional and non-functional requirements
2. ALEXANDRIA_SECURITY_THREAT_MODEL.md — 28 threats identified, mitigations defined
3. ALEXANDRIA_DATA_CLASSIFICATION_POLICY.md — PROJECT-SPECIFIC, GLOBAL, QUARANTINED classifications
4. ALEXANDRIA_ACCESS_CONTROL_POLICY.md — Principal model, RBAC, access control rules
5. ALEXANDRIA_ACCEPTANCE_CRITERIA.md — 70+ testable acceptance criteria across ALEX-001 through ALEX-020

**Next step: Checkpoint 2 — Architecture and Design (requires further authorization per directive).**

Stopping here per directive: *"Stop after completing Checkpoint 1 and present the deliverables, evidence, outstanding decisions and proposed architecture direction for review. Do not proceed to Checkpoint 2 without further authorization."*
