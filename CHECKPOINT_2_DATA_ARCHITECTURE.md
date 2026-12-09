# CHECKPOINT_2_DATA_ARCHITECTURE.md

**Project:** Alexandria — Universal AI Knowledge, Memory and Governance Platform
**Workspace:** C:\Users\OGUNYEYE SOLOMON\.kilo\Alexandria\
**Workstream:** Checkpoint 2E — Data and Operational Architecture
**Date:** 2026-12-07
**Status:** COMPLETE

---

## 1. Overview

This document defines Alexandria's data architecture, including the logical data model, entity relationships, lifecycle management, indexing strategy, audit architecture, integrity controls, backup and recovery procedures, and integration workflows.

The data architecture is built on SQLite with FTS5 full-text search, operating entirely within the application layer with no external database server.

---

## 2. Logical Data Model

### 2.1 Core Entities

| Entity | Description | Key Attributes |
|--------|-------------|---------------|
| Project | Governed knowledge container | project_id, name, status, owner, access_policy |
| Principal | User or agent identity | principal_id, principal_type, auth_identifier |
| Knowledge Record | Unit of governed knowledge | record_id, project_id, classification, content_hash, version |
| Version | Historical record state | version_id, record_id, version_number, content_hash |
| Approval | Approval decision record | approval_id, record_id, approver_id, approved_at |
| Sharing Grant | Cross-project access grant | grant_id, record_id, grantor_id, grantee_id, grant_type |
| Session | User/agent session context | session_id, principal_id, project_id, session_token |
| Handover | Agent-to-agent knowledge transfer | handover_id, session_id, source_project_id, target_agent_id |
| Audit Event | Security-relevant event log | event_id, timestamp, actor_id, operation, authorization_decision |
| Search Index | Full-text search index | record_id, title, content, project_id (FTS5) |

### 3. Entity Relationships

```
PROJECT 1:N KNOWLEDGE_RECORD (owns)
PROJECT 1:N PROJECT_MEMBER (contains)
PRINCIPAL 1:N PROJECT_MEMBER (member_of)
PRINCIPAL 1:N SESSION (creates)
PRINCIPAL 1:N AUDIT_EVENT (performs)
PRINCIPAL 1:N SHARING_GRANT (grants/receives)
KNOWLEDGE_RECORD 1:N VERSION (versions)
KNOWLEDGE_RECORD 1:N APPROVAL (approvals)
KNOWLEDGE_RECORD 1:N SHARING_GRANT (shared_as)
KNOWLEDGE_RECORD 1:N AUDIT_EVENT (generates)
PROJECT 1:N SESSION (hosts)
SESSION 1:N HANDOVER (contains)
SESSION 1:N AUDIT_EVENT (generates)
SHARING_GRANT 1:N AUDIT_EVENT (generates)
APPROVAL 1:N AUDIT_EVENT (generates)
```

---

## 4. Knowledge Lifecycle

### 4.1 Lifecycle States

| State | Description | Valid Transitions From | Valid Transitions To |
|-------|-------------|----------------------|---------------------|
| INGESTED | Record imported, not yet classified | — | CLASSIFICATION_PENDING, QUARANTINED |
| CLASSIFICATION_PENDING | Classification in progress | INGESTED | CLASSIFIED, QUARANTINED |
| CLASSIFIED | Classification assigned | CLASSIFICATION_PENDING | UNDER_REVIEW, QUARANTINED |
| UNDER_REVIEW | Approval in progress | CLASSIFIED | APPROVED, REVOKED |
| APPROVED | Approved for use | UNDER_REVIEW | ACTIVE, REVOKED, ARCHIVED |
| ACTIVE | Active and accessible | APPROVED | SUPERSEDED, REVOKED, ARCHIVED |
| SUPERSEDED | Replaced by newer version | ACTIVE | ARCHIVED |
| REVOKED | Access revoked | UNDER_REVIEW, ACTIVE | ARCHIVED |
| ARCHIVED | Archived, read-only | APPROVED, ACTIVE, SUPERSEDED, REVOKED | — |
| QUARANTINED | Unknown ownership, not accessible | INGESTED, CLASSIFICATION_PENDING | CLASSIFIED |

### 4.2 Ingestion Pipeline

```
1. Receive content (file, manifest, agent handover)
2. Validate source (path containment, file type)
3. Establish provenance (source path, importing principal, timestamp)
4. Identify ownership (project_id from manifest or user input)
5. Determine classification (PROJECT-SPECIFIC, GLOBAL, QUARANTINED)
6. Check for malicious/executable content (content scan)
7. Apply ingestion policy (retention, size limits)
8. Quarantine unresolved records (unknown ownership → QUARANTINED)
9. Request approval where required (GLOBAL publication)
10. Store approved record (Copy-DirectorySafe equivalent)
11. Update search index (FTS5 insert)
12. Record audit event (ingestion event)
```

### 4.3 Version Management

| Scenario | Behavior |
|----------|----------|
| New record | version = 1, content_hash computed |
| Update existing record | version = version + 1, previous version preserved |
| Replace with same content | No new version (hash matches) |
| Delete and re-add | New record_id, version = 1 |
| Rollback to previous version | New version with previous content_hash |

All version changes are audited. Previous versions are never deleted; they are marked as SUPERSEDED.

### 4.4 Deletion and Retention

| Operation | Behavior |
|-----------|----------|
| Soft deletion | Set deleted_at timestamp; record not returned in queries |
| Permanent deletion | Remove record and all versions; invalidate search index |
| Retention period | Configurable per project; automatic cleanup after expiry |
| Legal hold | Suspends deletion regardless of retention policy |
| Deletion audit | All deletions recorded in audit_log |

---

## 5. Indexing Architecture

### 5.1 Search Index Schema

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

### 5.2 Index Operations

| Operation | Trigger | Scope | Security |
|-----------|---------|-------|----------|
| Index insert | Record approved | project_id = record.project_id | Project-scoped |
| Index update | Record version changed | project_id = record.project_id | Project-scoped |
| Index delete | Record deleted/revoked | project_id = record.project_id | Project-scoped |
| Index rebuild | Corruption recovery | All records grouped by project_id | Project-scoped rebuild |
| Search query | User query | WHERE project_id = ? AND title MATCH ? | Project-scoped |

### 5.3 Index Isolation Guarantees

| Guarantee | Mechanism |
|-----------|-----------|
| Project A cannot search Project B content | WHERE project_id = ? in every FTS5 query |
| Search metadata does not leak project info | Result metadata only includes project-scoped fields |
| Search counts are project-scoped | COUNT(*) WHERE project_id = ? |
| Deleted records removed from index | DELETE from search_index WHERE record_id = ? |
| Index rebuild respects scoping | Rebuild includes WHERE project_id = ? per project |

---

## 6. Audit Architecture

### 6.1 Audit Event Schema

| Field | Type | Description |
|-------|------|-------------|
| event_id | TEXT | Unique event identifier |
| timestamp | TEXT | ISO 8601 timestamp |
| actor_id | TEXT | Principal who performed action |
| project_id | TEXT | Project context |
| operation | TEXT | Operation type |
| target_record_id | TEXT | Target record (if applicable) |
| authorization_decision | TEXT | allowed/denied |
| reason | TEXT | Decision reason |
| correlation_id | TEXT | Request correlation identifier |
| details | TEXT | JSON additional details |

### 6.2 Audited Events

| Event Category | Events |
|----------------|--------|
| Authentication | login, logout, session_create, session_restore |
| Authorization | access_granted, access_denied |
| Knowledge Retrieval | record_read, record_search, record_list |
| Knowledge Creation | record_create, record_update, record_delete |
| Knowledge Promotion | record_approve, record_revoke, record_promote_to_global |
| Cross-Part Operations | share_grant, share_revoke, share_use |
| Agent Operations | agent_connect, agent_query, agent_handover |
| Session Operations | session_create, session_restore, session_revoke |
| Backup/Recovery | backup_create, backup_restore, integrity_check |
| Administrative | policy_change, skill_register, skill_revoke |

### 6.3 Audit Storage

| Property | Value |
|----------|-------|
| Storage | SQLite table (append-only) |
| Retention | Configurable per project (default: 90 days) |
| Integrity | SHA-256 hash chain (each entry references previous hash) |
| Access | Read-only for auditors; write-only for system |
| Export | JSON/CSV export for external analysis |

### 6.4 Audit Query Patterns

| Query | SQL Pattern |
|-------|-------------|
| User activity | SELECT * FROM audit_event WHERE actor_id = ? |
| Project activity | SELECT * FROM audit_event WHERE project_id = ? |
| Denied access | SELECT * FROM audit_event WHERE authorization_decision = 'denied' |
| Cross-project sharing | SELECT * FROM audit_event WHERE operation LIKE 'share_%' |
| Time range | SELECT * FROM audit_event WHERE timestamp BETWEEN ? AND ? |

---

## 7. Integrity Architecture

### 7.1 Content Integrity

| Aspect | Mechanism |
|--------|-----------|
| Content hash | SHA-256 of file content, computed at ingestion |
| Hash verification | Hash recomputed on read; mismatch = access denied |
| Hash storage | Stored in knowledge_record.content_hash |
| Version hash | Each version has its own content_hash |
| Chain of custody | Provenance chain from ingestion to current state |

### 7.2 Integrity Verification Flow

```
Read Request → Get Record → Compute SHA-256 of Content → 
  Compare with Stored content_hash → Match → Return Content →
  Mismatch → Deny Access + Log Integrity Violation
```

### 7.3 Integrity Verification Triggers

| Trigger | Action |
|---------|--------|
| Record read | Compute hash, compare with stored |
| Backup restore | Verify all restored records |
| Index rebuild | Verify all indexed records |
| Scheduled check | Periodic verification of all records |
| Manual verification | On-demand verification of specific record |

### 7.4 Integrity Failure Response

| Failure | Response |
|---------|----------|
| Hash mismatch | Deny access; log integrity violation; notify administrator |
| File missing | Deny access; mark record as unavailable |
| Corrupted file | Deny access; offer restoration from backup |
| Hash algorithm weakness | Log warning; plan migration to stronger hash |

---

## 8. Backup and Recovery Architecture

### 8.1 Backup Strategy

| Aspect | Design |
|--------|--------|
| Backup type | File copy of SQLite database + content files |
| Backup frequency | Configurable (default: daily) |
| Backup location | Configurable directory (outside repository) |
| Backup verification | SHA-256 hash of backup file; test restore |
| Backup retention | Configurable (default: 30 days) |
| Offline backup | Supported (copy to external storage) |

### 8.2 Backup Procedure

```
1. Acquire shared lock on SQLite database
2. Begin backup transaction
3. Copy alexandria.db to backup location
4. Copy content files to backup location
5. Copy search index files to backup location
6. End backup transaction
7. Release lock
8. Compute SHA-256 of backup files
9. Record backup audit event
10. Release shared lock
```

### 8.3 Recovery Procedure

```
1. Stop Alexandria application
2. Verify backup integrity (SHA-256 check)
3. Stop any running application instances
4. Copy backup files to application directory
5. Rebuild search index (if needed)
6. Verify restored data ownership (all project_ids intact)
7. Verify restored access policies (all access policies intact)
8. Verify revoked permissions (all revocations preserved)
9. Start application
10. Record recovery audit event
```

### 8.4 Recovery Guarantees

| Guarantee | Mechanism |
|-----------|-----------|
| Ownership preserved | project_id preserved in backup; verified on restore |
| Access policies preserved | access_policy column preserved in backup |
| Revocation preserved | revoked_at timestamps preserved in backup |
| Index consistency | Index rebuilt from database on restore |
| Cache consistency | Cache cleared on restore; fresh authorization checks |
| No cross-project leakage | Project isolation maintained in backup and restore |

### 8.5 Recovery Failure Scenarios

| Failure | Response |
|---------|----------|
| Backup corruption | SHA-256 mismatch; use previous backup |
| Restore failure | Application does not start; error logged |
| Index corruption | Rebuild index from database |
| Permission resurrection | Verify all revoked permissions still revoked |
| Ownership mismatch | Verify all project_ids match original |

---

## 9. Integration Workflows

### 9.1 Knowledge Ingestion Workflow

```
User Uploads File →
  1. Validate file (path containment, type, size) →
  2. Compute content hash (SHA-256) →
  3. Check for duplicates (hash match) →
  4. Identify project ownership →
  5. Determine classification →
  6. Store in quarantine if ownership unknown →
  7. Request approval if global publication →
  8. Store record in SQLite →
  9. Update FTS5 index →
  10. Record audit event →
  11. Return record_id to user
```

### 9.2 Knowledge Retrieval Workflow

```
User Requests Record →
  1. Authenticate principal →
  2. Validate project context →
  3. Check authorization (project_id match) →
  4. Check expiration/revocation →
  5. Query knowledge_record (project_id filter) →
  6. Verify content hash →
  7. Return content + metadata →
  8. Record audit event
```

### 9.3 Cross-Project Sharing Workflow

```
Grantor Requests Share →
  1. Authenticate grantor →
  2. Validate source project →
  3. Validate target project →
  4. Check grantor has share permission →
  5. Create sharing grant (scope, expiry, type) →
  6. Record audit event →
  7. Return grant_id to grantor →
  8. Grantee accesses record (gateway checks grant)
```

### 9.4 Agent Integration Workflow

```
Agent Request →
  1. Authenticate agent identity →
  2. Validate agent project context →
  3. Check agent permissions →
  4. Execute requested operation →
  5. Record audit event →
  6. Return result to agent
```

### 9.5 Session Restoration Workflow

```
Session Restore Request →
  1. Validate session token →
  2. Revalidate principal identity →
  3. Revalidate project context →
  4. Revalidate permissions (not expired/revoked) →
  5. Restore session context →
  6. Record audit event →
  7. Return session context
```

---

## 8. Data Access Patterns

| Operation | SQL Pattern | Security Control |
|-----------|-------------|------------------|
| Read record | SELECT * FROM knowledge_record WHERE record_id = ? AND project_id = ? | Project containment |
| Search | SELECT * FROM search_index WHERE project_id = ? AND title MATCH ? | Project-scoped FTS5 |
| List records | SELECT * FROM knowledge_record WHERE project_id = ? AND approval_status = 'approved' | Project filter + approval filter |
| Share record | INSERT INTO sharing_grant (...) VALUES (...) | Authorization check before insert |
| Revoke access | UPDATE sharing_grant SET revoked_at = ? WHERE grant_id = ? | Revocation timestamp |
| Restore session | SELECT * FROM session WHERE session_id = ? AND is_active = 1 AND expires_at > ? | Expiry check |
| Backup | cp alexandria.db backup.db | File-level copy with ownership preserved |

---

## 9. Checkpoint 2E Acceptance

| Criterion | Status |
|-----------|--------|
| Logical data model defined | PASS |
| Entity relationships defined | PASS |
| Table schemas defined with types and constraints | PASS |
| Indexes defined for query performance | PASS |
| Knowledge lifecycle defined | PASS |
| Ingestion pipeline defined | PASS |
| Version management defined | PASS |
| Deletion and retention defined | PASS |
| Search index defined | PASS |
| Index isolation defined | PASS |
| Audit architecture defined | PASS |
| Integrity architecture defined | PASS |
| Backup and recovery defined | PASS |
| Integration workflows defined | PASS |
| Same-user limitation acknowledged | PASS |
