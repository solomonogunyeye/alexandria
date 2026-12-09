# Alexandria Access Control Policy

**Project:** Alexandria — Universal AI Knowledge, Memory and Governance Platform
**Workspace:** C:\Users\OGUNYEYE SOLOMON\.kilo\Alexandria\
**Date:** 2026-12-07
**Status:** CHECKPOINT 1 DELIVERABLE

---

## 1. Purpose

This policy defines how access to knowledge records is controlled within Alexandria. Access control is enforced at the application level on every request. It is distinct from classification (which determines default scope) and from authentication (which establishes identity).

---

## 2. Principal Model

Alexandria recognizes the following principal types:

| Principal Type | Description | Authentication Method |
|---------------|-------------|----------------------|
| Owner / Administrator | Full administrative access across all projects | Local authentication |
| Project Administrator | Administrative access within specific projects | Local authentication |
| Project Contributor | Read/write access within specific projects | Local authentication |
| Read-Only Project User | Read-only access within specific projects | Local authentication |
| Authorized Agent | AI agent with scoped, project-limited access | Agent identity mapping |
| Unauthenticated / Unknown | No valid credentials | Denied by default |

---

## 3. Access Control Model

Alexandria uses a **project-scoped, role-based access control (RBAC)** model. Every access decision evaluates:

1. **Principal identity** — who is making the request (validated server-side, never trusted from client)
2. **Project context** — which project the request targets (validated server-side, never trusted from client)
3. **Requested operation** — read, write, create, delete, approve, share, revoke
4. **Target record** — which specific record is being accessed
5. **Access policy** — the policy attached to the target record
6. **Authorization state** — current, valid, non-expired, non-revoked permissions

An agent-supplied `project_id` is **NOT** sufficient authorization. Project context is validated independently on every protected request.

---

## 4. Access Control Rules

### RULE-AC-001 — Default deny

Access to any knowledge record is denied by default. Access is granted only when an explicit, valid, non-expired, non-revoked authorization exists.

### RULE-AC-002 — Project-scoped access

A principal can access a PROJECT-SPECIFIC record only if:
- The principal's project context matches the record's `project_id`, AND
- The principal has a valid permission for the requested operation on that project, AND
- The authorization has not expired or been revoked.

### RULE-AC-003 — Global access

A principal can access a GLOBAL record only if:
- The principal has a valid permission for global knowledge access, AND
- The principal has a valid permission for the requested operation on the record, AND
- The authorization has not expired or been revoked.

### RULE-AC-004 — QUARANTINED access

QUARANTINED records are accessible to no one until classified. No principal may read, write, or modify a QUARANTINED record except to classify it.

### RULE-AC-005 — Fail-closed

When ownership, authorization, or project context cannot be established:
- Deny retrieval.
- Do not fall back to GLOBAL.
- Do not search all projects.
- Do not expose record existence unnecessarily.
- Log the security event.

### RULE-AC-006 — Revocation is immediate

Revoked permissions take effect immediately for subsequent requests. Cached results containing authorized content must be invalidated or bypassed when authorization changes.

### RULE-AC-007 — Expiration is enforced

Expired permissions are rejected for subsequent requests. Cached results must not be served past permission expiry.

### RULE-AC-008 — One-time authorization

One-time permissions are invalidated after a single use. They cannot be reused.

### RULE-AC-009 — Agent identity validation

Agent identity is validated independently on every request. An agent cannot change its identity to obtain another project's access. An agent-supplied principal identity is not trusted.

### RULE-AC-010 — Cross-project authorization

Cross-project access requires:
- An explicit, scoped authorization from an authorized approver
- The requesting identity authenticated
- Source project and target project identified
- Requested scope identified
- Legitimate documented reason
- Access policy permitting the operation
- Audit record of the approval

Cross-project authorization is scoped: one-time, time-limited, record-specific, or read-only. Revocation takes effect immediately for subsequent requests.

---

## 5. Permission Matrix

| Operation | Owner/Admin | Project Admin | Project Contributor | Read-Only User | Authorized Agent | Unauthenticated |
|-----------|-------------|---------------|---------------------|----------------|------------------|-----------------|
| Read own project records | Yes | Yes (assigned projects) | Yes (assigned projects) | Yes (assigned projects) | Yes (scoped) | No |
| Write own project records | Yes | Yes (assigned projects) | Yes (assigned projects) | No | Yes (scoped) | No |
| Create records | Yes | Yes (assigned projects) | Yes (assigned projects) | No | Yes (scoped) | No |
| Delete records | Yes | Yes (assigned projects) | Yes (assigned projects) | No | No | No |
| Approve records | Yes | Yes (assigned projects) | No | No | No | No |
| Revoke records | Yes | Yes (assigned projects) | No | No | No | No |
| Share records cross-project | Yes | Yes (assigned projects) | No | No | No | No |
| Publish to GLOBAL | Yes | Yes (assigned projects) | No | No | No | No |
| Manage project registry | Yes | Yes (own project) | No | No | No | No |
| View audit log | Yes | Yes (own project) | No | No | No | No |
| Manage sessions | Yes | Yes (own project) | Yes (own sessions) | Yes (own sessions) | Yes (own sessions) | No |

---

## 6. Authorization Evaluation Flow

```
REQUEST RECEIVED
    │
    ▼
Authenticate principal ─────────> FAIL: Deny (401)
    │
    ▼
Validate project context ───────> FAIL: Deny (403) - unknown context
    │
    ▼
Lookup record + classification ───> FAIL: Deny (404) - not found or QUARANTINED
    │
    ▼
Evaluate access policy ─────────> FAIL: Deny (403) - insufficient permission
    │
    ▼
Check expiration/revocation ─────> FAIL: Deny (403) - expired or revoked
    │
    ▼
Enforce project scope ───────────> FAIL: Deny (403) - project mismatch
    │
    ▼
EXECUTE OPERATION + AUDIT LOG
```

---

## 7. Session Management and Access Control

Every session must have:
- An explicit project context
- An authenticated principal identity
- Current permissions for that project
- An expiry timestamp

Session restoration must revalidate:
- Principal identity (still valid)
- Project identity (still active)
- Current permissions (not expired or revoked)
- Record access rights (still applicable)

A restored session must NOT retain permissions that have since been revoked.

---

## 8. Cache and Access Control

Every cached result must carry the relevant access context:
- Principal identity
- Active project
- Authorized scopes
- Access-policy version
- Relevant record versions

Cache keys must account for all of the above. A cache entry generated under Project A must not be served to Project B. Authorization changes must invalidate or safely bypass stale cached results.

---

## 9. Same-User Limitation

Per MASTER_POLICY.md section 13:

> "On Windows, when Kilo runs under the same user identity that owns the protected files, NTFS read-only attributes provide tamper deterrence and detection, not a hard security boundary against that same identity."

Alexandria inherits this limitation:
- Application-level access controls are implemented and enforced.
- OS-level isolation is NOT claimed. A process running under the same Windows user as Alexandria may modify application files, database files, or audit records directly at the filesystem level.
- Alexandria detects modification via content hashing and integrity verification, but cannot prevent same-user modification at the OS level.

This is a documented limitation, not a defect.

---

## 10. Audit Requirements for Access Control

All access control decisions must be audited:
- Successful authorization (operation, principal, record, outcome)
- Denied authorization (operation, principal, record, reason)
- Revoked permission used (attempted operation, principal, record)
- Expired permission used (attempted operation, principal, record)
- Cross-project approval (approver, requester, scope, reason)
- Cross-project revocation (revoker, requester, scope)

Audit records must not contain secrets, credentials, or complete private document contents.

---

## 11. Out of Scope

- OS-level file permissions as primary access control
- Multi-factor authentication (future consideration)
- Single sign-on integration (future consideration)
- LDAP/Active Directory integration (future consideration)

Access control is application-level, using local authentication and authorization.

---

## 12. Checkpoint 1 Acceptance

| Criterion | Status |
|-----------|--------|
| Principal model defined (Owner, Project Admin, Contributor, Read-Only, Agent, Unauthenticated) | PASS |
| Default deny rule defined | PASS |
| Project-scoped access rules defined | PASS |
| Global access rules defined | PASS |
| QUARANTINED access rules defined | PASS |
| Fail-closed behavior defined | PASS |
| Revocation and expiration enforcement defined | PASS |
| One-time authorization defined | PASS |
| Agent identity validation defined | PASS |
| Cross-project authorization workflow defined | PASS |
| Session revalidation on restore defined | PASS |
| Cache isolation with access context defined | PASS |
| Same-user limitation documented | PASS |
| Audit requirements for access control defined | PASS |
| Alignment with ALEX-002 through ALEX-007, ALEX-012, ALEX-013 | PASS |
