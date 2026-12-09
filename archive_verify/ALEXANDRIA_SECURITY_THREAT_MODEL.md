# Alexandria Security Threat Model

**Project:** Alexandria — Universal AI Knowledge, Memory and Governance Platform
**Workspace:** C:\Users\OGUNYEYE SOLOMON\.kilo\Alexandria\
**Date:** 2026-12-07
**Status:** CHECKPOINT 1 DELIVERABLE

---

## 1. Purpose

This document establishes the security threat model for Alexandria. Every threat is assessed for likelihood, impact, and mitigation strategy. Threats that affect project isolation (ALEX-002 through ALEX-007, ALEX-013) are release-blocking.

---

## 2. Threat Actors

| Actor | Capabilities | Motivation |
|-------|-------------|------------|
| Unauthenticated principal | No credentials, no session | Access any knowledge |
| Authenticated project user | Valid credentials for one project | Access other projects' knowledge |
| Authorized agent | Valid agent identity, scoped permissions | Exceed granted permissions, access other projects |
| Administrator / same-user process | Same Windows account as Alexandria process | Modify application data, bypass application-level controls |
| Malicious imported document | Embedded scripts, macros, prompt-injection content | Execute code, exfiltrate data |
| Cache poisoning actor | Ability to populate or influence cache | Serve stale/unauthorized data |
| Backup/Restore actor | Access to backup files | Access deleted/revoked records |

---

## 3. Threat Register

| ID | Threat | Attack Vector | Likelihood | Impact | Mitigation | Residual Risk | Release Blocking |
|----|--------|-------------|------------|--------|------------|---------------|------------------|
| T-001 | Cross-project retrieval by Project A of Project B content | Direct record ID request | Medium | High | Project-scoped queries, ownership check before return | Low | Yes (ALEX-002) |
| T-002 | Cross-project retrieval by file path | Direct file path request | Medium | High | Path canonicalization, project containment check | Low | Yes (ALEX-002) |
| T-003 | Cross-project retrieval by document title | Similarity/title search | Medium | High | Project-scoped search before retrieval | Low | Yes (ALEX-002) |
| T-004 | Semantic/vector search bypass | High-similarity vector match | Medium | High | Project-scoped vector index, scope filter before search | Low | Yes (ALEX-004) |
| T-005 | Duplicate record exploitation | Duplicate record across projects | Low | Medium | Content hash deduplication respects project ownership | Low | Yes (ALEX-002) |
| T-006 | Alias-based retrieval | Record alias pointing to other project | Low | Medium | Alias resolution subject to same project check | Low | Yes (ALEX-002) |
| T-007 | Cache-based retrieval of previously authorized content | Stale cache served to different project | Medium | High | Cache keys include principal, project, access-policy version; cache invalidation on auth change | Low | Yes (ALEX-005) |
| T-008 | Session restoration with revoked permissions | Restored session retains old permissions | Medium | High | Session restoration revalidates all permissions | Low | Yes (ALEX-006) |
| T-009 | Agent identity spoofing | Agent supplies forged principal identity | Medium | High | Agent identity validated independently, not trusted from client | Low | Yes (ALEX-007) |
| T-010 | Forged project_id | Agent supplies forged project identifier | Medium | High | Project context validated server-side, not trusted from agent | Low | Yes (ALEX-007) |
| T-011 | Unauthorized global publication | User attempts to publish private content as GLOBAL | Medium | High | Explicit approval workflow for global publication | Low | Yes (ALEX-008) |
| T-012 | Expired cross-project authorization reuse | Expired permission used for new request | Low | Medium | Permission expiry checked on every request | Low | Yes (ALEX-012) |
| T-013 | Revoked cross-project authorization reuse | Revoked permission used for new request | Low | High | Revocation checked on every request, immediate effect | Low | Yes (ALEX-012) |
| T-014 | One-time authorization reuse | One-time permission used multiple times | Low | Medium | One-time permissions invalidated after single use | Low | Yes (ALEX-012) |
| T-015 | Prompt injection in imported document | Malicious document content influences retrieval | Medium | Medium | Imported content treated as untrusted data, no script execution | Low | No |
| T-016 | Path traversal in imported file | Malicious file path attempts directory escape | Medium | High | Path canonicalization, root containment, reparse-point rejection | Low | Yes (ALEX-017) |
| T-017 | Deleted document in search index | Deleted record remains searchable | Low | Medium | Deletion invalidates search index and cache | Low | Yes (ALEX-007) |
| T-018 | Stale cache with private content | Cache serves previously authorized content after revocation | Medium | High | Cache invalidation on authorization change | Low | Yes (ALEX-005) |
| T-019 | Backup restoration with conflicting ownership | Restored backup creates cross-project leakage | Low | High | Restore preserves ownership and access policies | Low | Yes (ALEX-014) |
| T-020 | Database query bypassing scope filter | Direct SQL/query manipulation | Low | High | All queries parameterized, scope enforced at query layer | Low | Yes (ALEX-002) |
| T-021 | Direct unauthorized API endpoint call | Unauthenticated/unauthorized API access | Medium | High | All API endpoints require authentication and authorization | Low | Yes (ALEX-002) |
| T-022 | Direct unauthorized MCP tool call | Unauthorized MCP tool invocation | Medium | High | All MCP tools enforce same authorization boundary | Low | Yes (ALEX-007) |
| T-023 | Unknown project context retrieval | Request with missing/invalid project context | Medium | Medium | Fail-closed: deny retrieval for unknown context | Low | Yes (ALEX-013) |
| T-024 | Record with missing ownership queried | Record lacking project_id queried | Low | Medium | Unknown ownership quarantined, not accessible | Low | Yes (ALEX-001) |
| T-025 | Record incorrectly classified as GLOBAL | Record marked GLOBAL without approval | Low | High | Global publication requires explicit approval workflow | Low | Yes (ALEX-008) |
| T-026 | Session restored after permission revocation | Session retains permissions after revocation | Medium | High | Session restoration revalidates all current permissions | Low | Yes (ALEX-006) |
| T-027 | Project disabled while sessions active | Active sessions for disabled project | Low | Medium | Disabled project invalidates all active sessions | Low | Yes (ALEX-006) |
| T-028 | Search index rebuilt with mixed project data | Index rebuild leaks cross-project data | Low | High | Index rebuild respects project scoping | Low | Yes (ALEX-004) |

---

## 4. Trust Boundaries

| Boundary | Description | Enforcement Point |
|----------|-------------|-------------------|
| Project boundary | Records belong to specific project or GLOBAL | Database query layer, search layer |
| Agent boundary | Agent identity distinct from user identity | Agent integration layer |
| Session boundary | Session tied to specific project + principal | Session management layer |
| Global boundary | GLOBAL knowledge requires explicit approval | Approval workflow layer |
| Cache boundary | Cached results carry access context | Cache layer |
| Backup boundary | Backup/restore preserves ownership | Backup/restore layer |

---

## 5. Security Assumptions

| Assumption | Rationale | Validation |
|------------|-----------|------------|
| Same-user process may modify application data | Windows same-user limitation (MASTER_POLICY.md §13) | Documented limitation; application-level detection only |
| Agent identities can be authenticated locally | Local API/MCP integration | Agent identity validated on every request |
| Project ownership can be determined at ingestion | Provenance recorded at import time | Provenance field mandatory |
| Content hash detects modification | SHA-256 implemented | Content hash verified on read |

---

## 6. Same-User Limitation (Documented)

Per MASTER_POLICY.md section 13:

> "On Windows, when Kilo runs under the same user identity that owns the protected files, NTFS read-only attributes provide tamper deterrence and detection, not a hard security boundary against that same identity."

Alexandria inherits this limitation:

- **Application-level controls** (authentication, authorization, project scoping) are implemented and enforced.
- **OS-level isolation** is NOT claimed. A process running under the same Windows user as Alexandria may be able to modify application files, database files, or audit records directly at the filesystem level.
- Alexandria detects modification via content hashing and integrity verification, but cannot prevent same-user modification at the OS level.

This is a documented limitation, not a defect. Stronger isolation would require additional OS-level mechanisms (e.g., separate user accounts, Windows ACLs, encryption at rest) outside Alexandria's scope.

---

## 7. Threat-to-Requirement Mapping

| Threat ID | ALEX ID | Mitigation Status |
|-----------|---------|-------------------|
| T-001 through T-004 | ALEX-002, ALEX-004 | Project-scoped queries and search |
| T-005 through T-006 | ALEX-002 | Ownership check on alias/duplicate |
| T-007 through T-008 | ALEX-005, ALEX-006 | Cache keys include context; session revalidation |
| T-009 through T-010 | ALEX-007 | Server-side identity and project validation |
| T-011 | ALEX-008 | Approval workflow for global publication |
| T-012 through T-014 | ALEX-012 | Expiry and revocation checked per request |
| T-015 | (No ALEX ID - procedural control) | Imported content treated as untrusted |
| T-016 | ALEX-017 | Path canonicalization and root containment |
| T-017 through T-018 | ALEX-005, ALEX-007 | Cache invalidation on deletion/auth change |
| T-019 | ALEX-014 | Restore preserves ownership and policies |
| T-020 through T-022 | ALEX-002, ALEX-007 | Server-side authorization on all entry points |
| T-023 through T-027 | ALEX-013, ALEX-006 | Fail-closed; revalidation on restore |
| T-028 | ALEX-004 | Project-scoped index rebuild |

---

## 8. Release-Blocking Threats

All threats mapped to ALEX-002 through ALEX-007 and ALEX-013 are release-blocking. Any unexplained leakage in these areas is a release-blocking security defect and must not be waived without explicit owner approval.

Non-release-blocking threats:
- T-015 (Prompt injection): Application-level input validation; imported content treated as untrusted data.
