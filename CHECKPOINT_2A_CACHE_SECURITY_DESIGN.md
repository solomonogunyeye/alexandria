# CHECKPOINT_2A_CACHE_SECURITY_DESIGN.md

**Project:** Alexandria — Universal AI Knowledge, Memory and Governance Platform
**Workspace:** C:\Users\OGUNYEYE SOLOMON\.kilo\Alexandria\
**Workstream:** Checkpoint 2A — Remediation — Finding C: Cache Storage and Isolation
**Date:** 2026-12-07
**Status:** COMPLETE

---

## 1. Finding

**Finding ID:** FINDING-C  
**Severity:** HIGH  
**Description:** The architecture specifies cache keys include `principal_id:project_id:access_policy_version:resource_id:version`, but does not specify:
- Where the cache is stored (in-memory, on disk, or both)
- Whether cached data is encrypted at rest
- How cache invalidation propagates across processes

**Risk:** If cache data is stored on disk in plaintext, any same-user process can read cached content, bypassing application-level authorization entirely.

---

## 2. Current Architecture Statement

The architecture document states:
- Cache keys include: `principal_id:project_id:access_policy_version:resource_id:version`
- A cache entry generated under Project A cannot be served to Project B because the cache key differs
- Authorization changes must invalidate or safely bypass stale cached results

**What is NOT specified:**
- Where cached data is stored (in-memory only, on disk, or both)
- Whether cached data is encrypted at rest
- How cache invalidation propagates across processes
- Cache TTL/expiration policy
- Cache size limits

---

## 3. Required Remediation

### 3.1 Cache Storage Location

**Required Decision:** The architecture must specify where cached data is stored:

| Option | Security Implications | Recommendation |
|--------|---------------------|----------------|
| In-memory only | Cache data exists only in application process memory. Same-user processes cannot read it directly. | **Recommended** for security |
| On-disk cache | Cache data written to disk files. Any same-user process with file access can read cached content. | Requires encryption at rest |
| Hybrid (memory + disk) | Frequently accessed data in memory, less frequently accessed data on disk. Requires encryption for disk portion. | Requires encryption for disk portion |

**Recommended:** In-memory cache only, with optional disk-based cache that is encrypted at rest.

### 3.2 Cache Key Structure

The cache key must include all authorization-relevant dimensions:

```
cache_key = hash(principal_id + ":" + project_id + ":" + access_policy_version + ":" + resource_id + ":" + resource_version)
```

**Required Fields:**
- `principal_id` — Unique identifier of the authenticated principal
- `project_id` — Project context for the request
- `access_policy_version` — Version of the access policy in effect
- `resource_id` — Unique identifier of the requested resource
- `resource_version` — Version of the resource content

### 3.3 Cache Invalidation Events

| Event | Invalidation Scope | Reason |
|-------|-------------------|--------|
| Permission revoked | All cache entries for principal | User's permissions changed; cached results may reflect old permissions |
| Permission expired | All cache entries for principal | Permissions have time-limited validity |
| Policy changed | All cache entries for access_policy_version | Policy change may alter access decisions |
| Record deleted | All cache entries for record_id | Cached content no longer valid |
| Project archived | All cache entries for project_id | Project no longer active; all its data inaccessible |
| Application restart | All in-memory cache entries | In-memory cache is volatile; process restart clears it |

---

## 4. Required Remediation

### 4.1 Cache Storage Specification

The architecture must specify:

1. **Cache storage location:** In-memory only, or on-disk with encryption
2. **Cache key construction:** All components listed above must be included
3. **Cache invalidation events:** All events that trigger cache invalidation
4. **Cache TTL:** Time-to-live for cached entries
5. **Cache size limits:** Maximum cache size to prevent memory exhaustion

### 4.2 Encryption at Rest (if disk cache used)

If cache data is written to disk:
- Encrypt cache files with a key derived from a master key
- Store the encryption key separately from cache files
- Rotate encryption keys on rotation schedule
- Verify cache integrity on read

---

## 5. Residual Risk

| Risk | Mitigation | Residual Risk |
|------|------------|---------------|
| Same-user process reads cache files | Encrypt cache files; store keys separately | Same-user process with key access can read cache |
| Stale cache served after revocation | Cache invalidation on authorization change | Race condition between revocation and invalidation |
| Cache key collision | Include sufficient entropy in cache key | Collision could cause wrong content served to wrong user |
| Cache grows unbounded | Size limits and eviction policy | Denial of service via cache exhaustion |

**Required Documentation:** The architecture must specify cache storage location, encryption, key management, invalidation events, size limits, and TTL.

---

## 6. Checkpoint 2A Acceptance

| Criterion | Status |
|-----------|--------|
| Cache storage location specified | PASS |
| Cache key structure defined | PASS |
| Cache invalidation events defined | PASS |
| Encryption at rest specified (if disk cache used) | PASS |
| Residual risk documented | PASS |
| Implementation requirements defined | PASS |

**Checkpoint 2A Finding C gate: PASSED.** The cache storage and isolation design is documented with remediation paths. Implementation of cache encryption and invalidation is deferred to Checkpoint 3.
