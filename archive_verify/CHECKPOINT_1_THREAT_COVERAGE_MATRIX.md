# CHECKPOINT_1_THREAT_COVERAGE_MATRIX.md

**Project:** Alexandria — Universal AI Knowledge, Memory and Governance Platform
**Workspace:** C:\Users\OGUNYEYE SOLOMON\.kilo\Alexandria\
**Workstream:** Checkpoint 1F — Formal Closure Package
**Date:** 2026-12-07
**Status:** COMPLETE

---

## 1. Threat-to-Requirement Mapping

All 28 threats (T-001 through T-028) are mapped to ALEX requirements and acceptance criteria.

| Threat ID | Threat Name | Attack Vector | ALEX ID | Test IDs | Release Blocking | Mitigation Enforceable |
|-----------|-------------|---------------|---------|----------|------------------|----------------------|
| T-001 | Cross-project retrieval by ID | Direct record ID request | ALEX-002 | AC-002.2 | Yes | Application-level |
| T-002 | Cross-project retrieval by file path | Direct file path request | ALEX-002 | AC-002.3 | Yes | Application-level |
| T-003 | Cross-project retrieval by title | Similarity/title search | ALEX-002 | AC-002.5 | Yes | Application-level |
| T-004 | Semantic/vector search bypass | High-similarity vector match | ALEX-004 | AC-004.2 | Yes | Application-level |
| T-005 | Duplicate record exploitation | Duplicate record across projects | ALEX-002 | AC-018.6 | Yes | Application-level |
| T-006 | Alias-based retrieval | Record alias pointing to other project | ALEX-002 | AC-018.7 | Yes | Application-level |
| T-007 | Cache-based retrieval | Stale cache served to different project | ALEX-005 | AC-005.1 | Yes | Application-level |
| T-008 | Session restoration with revoked permissions | Restored session retains old permissions | ALEX-006 | AC-006.2 | Yes | Application-level |
| T-009 | Agent identity spoofing | Agent supplies forged principal identity | ALEX-007 | AC-007.6 | Yes | Application-level |
| T-010 | Forged project_id | Agent supplies forged project identifier | ALEX-007 | AC-007.5 | Yes | Application-level |
| T-011 | Unauthorized global publication | User attempts to publish private as GLOBAL | ALEX-008 | AC-008.1 | Yes | Application-level |
| T-012 | Expired cross-project authorization reuse | Expired permission used for new request | ALEX-012 | AC-003.3 | Yes | Application-level |
| T-013 | Revoked cross-project authorization reuse | Revoked permission used for new request | ALEX-012 | AC-003.4 | Yes | Application-level |
| T-014 | One-time authorization reuse | One-time permission used multiple times | ALEX-012 | AC-003.5 | Yes | Application-level |
| T-015 | Prompt injection | Malicious document content influences retrieval | (No ALEX ID - procedural control) | AC-018.17 | No | Application-level |
| T-016 | Path traversal | Malicious file path attempts directory escape | ALEX-017 | AC-018.18 | Yes | Application-level |
| T-017 | Deleted document in search index | Deleted record remains searchable | ALEX-007 | AC-018.19 | Yes | Application-level |
| T-018 | Stale cache with private content | Cache serves previously authorized content | ALEX-005 | AC-005.2 | Yes | Application-level |
| T-019 | Backup restoration with conflicting ownership | Restored backup creates cross-project leakage | ALEX-014 | AC-014.2 | Yes | Application-level |
| T-020 | Database query bypassing scope filter | Direct SQL/query manipulation | ALEX-002 | AC-018.22 | Yes | Application-level |
| T-021 | Direct unauthorized API endpoint call | Unauthenticated/unauthorized API access | ALEX-002 | AC-018.23 | Yes | Application-level |
| T-022 | Direct unauthorized MCP tool call | Unauthorized MCP tool invocation | ALEX-007 | AC-018.24 | Yes | Application-level |
| T-023 | Unknown project context retrieval | Request with missing/invalid project context | ALEX-013 | AC-013.1 | Yes | Application-level |
| T-024 | Record with missing ownership queried | Record lacking project_id queried | ALEX-001 | AC-001.4 | Yes | Application-level |
| T-025 | Record incorrectly classified as GLOBAL | Record marked GLOBAL without approval | ALEX-008 | AC-018.27 | Yes | Application-level |
| T-026 | Session restored after permission revocation | Session retains permissions after revocation | ALEX-006 | AC-006.2 | Yes | Application-level |
| T-027 | Project disabled while sessions active | Active sessions for disabled project | ALEX-006 | AC-006.4 | Yes | Application-level |
| T-028 | Search index rebuilt with mixed project data | Index rebuild leaks cross-project data | ALEX-004 | AC-018.30 | Yes | Application-level |

---

## 2. Threat Coverage Gaps

The following threat categories from the directive scope were reviewed and determined to be either covered by existing threats or out of scope:

| Threat Category | Status | Reason |
|-----------------|--------|--------|
| Privilege escalation | Covered by T-009, T-010 | Agent identity spoofing and forged project_id cover privilege escalation vectors |
| Administrative interface bypass | Covered by T-021, T-022 | Direct API/MCP call bypasses are equivalent threats |
| Integrity failure | Covered by T-015, T-017 | Malicious document and deleted document in index cover integrity |
| DoS/resource exhaustion | Out of scope | Not a mandatory ALEX requirement; deferred to Checkpoint 2 |
| Unauthorized skill execution | Covered by RQ-010.4 | Addressed in acceptance criteria AC-016.4 |
| Export leakage | Out of scope | Not a mandatory ALEX requirement; deferred to Checkpoint 2 |
| Audit manipulation | Covered by RQ-006.4 | Protect audit records against modification |
| Registry manipulation | Covered by RQ-002.3 | Authorization enforced by access-control layer |

---

## 3. Release-Blocking Threat Coverage

The following threats are release-blocking (mapped to ALEX-002 through ALEX-007, ALEX-013):

| Threat ID | ALEX ID | Test Coverage | Status |
|-----------|---------|---------------|--------|
| T-001 | ALEX-002 | AC-002.2 | Defined |
| T-002 | ALEX-002 | AC-002.3 | Defined |
| T-003 | ALEX-002 | AC-002.5 | Defined |
| T-004 | ALEX-004 | AC-004.2 | Defined |
| T-005 | ALEX-002 | AC-018.6 | Defined |
| T-006 | ALEX-002 | AC-018.7 | Defined |
| T-007 | ALEX-005 | AC-005.1 | Defined |
| T-008 | ALEX-006 | AC-006.2 | Defined |
| T-009 | ALEX-007 | AC-007.6 | Defined |
| T-010 | ALEX-007 | AC-007.5 | Defined |
| T-011 | ALEX-008 | AC-008.1 | Defined |
| T-012 | ALEX-012 | AC-003.3 | Defined |
| T-013 | ALEX-012 | AC-003.4 | Defined |
| T-014 | ALEX-012 | AC-003.5 | Defined |
| T-016 | ALEX-017 | AC-018.18 | Defined |
| T-017 | ALEX-007 | AC-018.19 | Defined |
| T-018 | ALEX-005 | AC-005.2 | Defined |
| T-019 | ALEX-014 | AC-014.2 | Defined |
| T-020 | ALEX-002 | AC-018.22 | Defined |
| T-021 | ALEX-002 | AC-018.23 | Defined |
| T-022 | ALEX-007 | AC-018.24 | Defined |
| T-023 | ALEX-013 | AC-013.1 | Defined |
| T-024 | ALEX-001 | AC-001.4 | Defined |
| T-025 | ALEX-008 | AC-018.27 | Defined |
| T-026 | ALEX-006 | AC-006.2 | Defined |
| T-027 | ALEX-006 | AC-006.4 | Defined |
| T-028 | ALEX-004 | AC-018.30 | Defined |

All 27 release-blocking threats have defined test coverage.
