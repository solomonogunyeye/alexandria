# CHECKPOINT_2_SEARCH_CACHE_SESSION_REVIEW.md

**Project:** Alexandria — Universal AI Knowledge, Memory and Governance Platform
**Workspace:** C:\Users\OGUNYEYE SOLOMON\.kilo\Alexandria\
**Workstream:** Independent Architecture Audit — Search, Cache, Session Review
**Date:** 2026-12-07
**Status:** COMPLETE

---

## 1. Search Architecture Review

### 9.1 FTS5 Search Index Design

The architecture proposes using SQLite FTS5 for full-text search with the following schema:

```sql
CREATE VIRTUAL TABLE search_index USING fts5(
    record_id UNINDEXED,
    title,
    content,
    project_id UNINDEXED,
    classification UNINDEXED,
    content=knowledge_record,
    content_rowid=rowid
);
```

### 9.2 Search Index Isolation Concerns

**Gap 1: FTS5 Index is a Separate Database Object**

The FTS5 index is a separate virtual table from the main `knowledge_record` table. The architecture states that every search query includes `project_id = ?` in the WHERE clause. However:

- The FTS5 index is queried independently of the main knowledge_record table
- There is no database-level enforcement that FTS5 queries include project_id filtering
- If any code path queries the FTS5 index directly without a project_id filter, cross-project data leakage occurs through search results

**Risk:** HIGH. An attacker who can craft a direct FTS5 query (through a debugging endpoint, administrative tool, or SQL injection) can retrieve content from all projects, bypassing project isolation entirely.

**Required Mitigation:**
- Document that all FTS5 queries must include project_id filtering
- Consider wrapping all FTS5 access through the application layer only
- Add database-level triggers or views that enforce project_id filtering on FTS5 queries

### 9.2 Search Index Sync with Main Table

The architecture does not specify:
- How the FTS5 index is kept in sync with the knowledge_record table
- What happens if the FTS5 index becomes out of sync (e.g., record deleted from knowledge_record but still in FTS5 index)
- How index rebuilds handle project scoping

**Risk:** MEDIUM. Out-of-sync indexes can return deleted records or miss new records, leading to incorrect search results.

---

## 10. Cache Architecture Review

### 10.1 Cache Storage Location Not Specified

The architecture states that cache keys include `principal_id:project_id:access_policy_version:resource_id:version`, but does not specify:

- Where cached data is stored (in-memory only, on disk, or both)
- Whether cached data is encrypted at rest
- How cache invalidation propagates across processes

**Risk:** HIGH. If cache data is stored on disk in plaintext, any same-user process can read cached content, bypassing application-level authorization entirely.

### 10.2 Cache Invalidation Timing

The architecture states that cache invalidation occurs on authorization changes, but does not specify:
- How quickly invalidation propagates
- Whether there is a race condition where a cached result could be served after revocation but before invalidation completes
- Whether distributed caching (if any) is also invalidated

**Risk:** MEDIUM. A race condition could allow access to revoked content through cached results.

---

## 11. Session Architecture Review

### 11.1 Session Token Storage

Session tokens are stored in the SQLite database in plaintext. Any same-user process with database access can read all session tokens and hijack any session.

**Risk:** HIGH. Session hijacking through direct database access.

**Required Mitigation:** Store session tokens as salted hashes, not plaintext. Implement short session expiration times.

### 11.2 Session Restoration

Session restoration revalidates:
- Principal identity
- Project identity
- Current permissions
- Record access rights

However, the architecture does not specify:
- How session tokens are generated (randomness source, length)
- How session tokens are transmitted (secure cookie, header, etc.)
- How session fixation is prevented

**Risk:** MEDIUM. Weak session token generation or transmission could allow session hijacking.

---

## 12. Cross-Cutting Concerns

### 12.1 Search Result Metadata Leakage

Even if search results are filtered by project_id, search metadata (result counts, suggested queries, facet counts) could leak information about other projects' content. For example, if Project A searches for "confidential" and gets 0 results, but Project B has confidential documents, the count of 0 vs. non-zero could leak information about Project B's content.

**Risk:** LOW-MEDIUM. Information leakage through search metadata.

### 12.2 Search Index Rebuild

The architecture states that index rebuilds respect project scoping, but does not specify:
- How index rebuilds are triggered
- Who can trigger an index rebuild
- Whether index rebuilds are audited

**Risk:** MEDIUM. An index rebuild with incorrect project scoping could expose all content to all projects.

---

## 13. Search/Cache/Session Readiness Verdict

**VERDICT: NOT READY FOR IMPLEMENTATION**

| Component | Readiness | Key Gaps |
|-----------|-----------|----------|
| Search (FTS5) | PARTIAL | No direct access protection, no index sync specification |
| Cache | NOT READY | Storage location unspecified, no encryption, invalidation timing unclear |
| Session | PARTIAL | Token storage in plaintext, token generation not specified |

---

## 14. Required Changes Before Implementation

| Item | Description | Priority |
|------|-------------|----------|
| Specify cache storage location and encryption | Required for cache security | HIGH |
| Specify session token generation and storage | Required for session security | HIGH |
| Document FTS5 index access controls | Required for search security | HIGH |
| Define index rebuild procedure with project scoping | Required for index integrity | MEDIUM |
| Define search metadata leakage controls | Required to prevent information leakage | LOW |
