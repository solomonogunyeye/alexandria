# Alexandria Data Classification Policy

**Project:** Alexandria — Universal AI Knowledge, Memory and Governance Platform
**Workspace:** C:\Users\OGUNYEYE SOLOMON\.kilo\Alexandria\
**Date:** 2026-12-07
**Status:** CHECKPOINT 1 DELIVERABLE

---

## 1. Purpose

This policy defines how knowledge records are classified within Alexandria. Classification determines who can access a record, under what conditions, and how it may be shared across projects. All knowledge records must be assigned exactly one classification at ingestion.

---

## 2. Classification Levels

| Classification | Definition | Access Rule | Examples |
|---------------|------------|-------------|----------|
| **PROJECT-SPECIFIC** | Knowledge belonging to exactly one project. Not accessible from any other project without explicit cross-project authorization. | Accessible only within the owning project. Cross-project access requires explicit, scoped, auditable authorization. | Project architecture decisions, project-specific requirements, private operational logs, project chat histories, project credentials references |
| **GLOBAL** | Knowledge explicitly approved for reuse across all projects. Not a dumping ground for project-specific content. | Accessible from any project under the approved global scope. Global publication requires explicit approval workflow. | General engineering standards, approved reusable procedures, common technical references, approved governance policies |
| **QUARANTINED** | Knowledge with unknown or unresolved ownership. Not accessible until classified. | No access until classified into PROJECT-SPECIFIC or GLOBAL. | Records with missing project_id, records with malformed provenance, records imported without clear ownership |

---

## 3. Classification Rules

### RULE-DC-001 — Every record must have exactly one classification

Every knowledge record in Alexandria must be assigned exactly one of: PROJECT-SPECIFIC, GLOBAL, or QUARANTINED. A record cannot have multiple classifications simultaneously.

### RULE-DC-002 — Unknown ownership defaults to QUARANTINED, not GLOBAL

Records with unknown, missing, or unresolved project ownership must be classified as QUARANTINED. They must NOT default to GLOBAL. Access is denied until the record is classified into PROJECT-SPECIFIC or GLOBAL.

### RULE-DC-003 — Global publication requires explicit approval

A record cannot be classified as GLOBAL merely by being imported or created. Global publication requires an explicit approval workflow with an authorized approver, a documented reason, and audit logging.

### RULE-DC-004 — Reclassification requires re-approval

Changing a record's classification (e.g., PROJECT-SPECIFIC to GLOBAL, or QUARANTINED to PROJECT-SPECIFIC) requires the same approval workflow as the target classification. Reclassification is an auditable event.

### RULE-DC-005 — Project-specific content cannot become GLOBAL automatically

Private project documents, project-specific credentials, proprietary business information, personal information, project-specific chat histories, private operational logs, and unclassified records must never automatically become GLOBAL upon ingestion or any other operation.

---

## 4. Classification Metadata

Every knowledge record must carry the following classification metadata:

| Field | Description | Required |
|-------|-------------|----------|
| `classification` | One of: PROJECT-SPECIFIC, GLOBAL, QUARANTINED | Yes |
| `project_id` | Owning project identifier (required for PROJECT-SPECIFIC; null for GLOBAL/QUARANTINED) | Conditional |
| `classification_reason` | Reason for the classification | Yes |
| `classified_by` | Principal who performed the classification | Yes |
| `classified_at` | Timestamp of classification | Yes |
| `approval_record_id` | Reference to approval record (required for GLOBAL) | Conditional |
| `reclassification_history` | List of previous classification changes | Optional |

---

## 5. Classification Workflow

```
INGESTION
    │
    ▼
CLASSIFICATION_PENDING ───> (ownership known?) ───> CLASSIFIED
    │                              │
    │                              ▼
    │                        PROJECT-SPECIFIC
    │                        GLOBAL (requires approval)
    │                        QUARANTINED (ownership unknown)
    │
    ▼
(Reclassification possible with approval)
    │
    ▼
APPROVED / ACTIVE / SUPERSEDED / REVOKED / ARCHIVED / QUARANTINED
```

---

## 6. Classification and Access Control Interaction

Classification and access control are distinct but related:

- **Classification** determines the *default* access scope of a record.
- **Access control** enforces *who* can access a record within that scope.
- A PROJECT-SPECIFIC record is only accessible within its owning project, regardless of how broadly access control might otherwise permit.
- A GLOBAL record is accessible across projects, but still subject to access control (e.g., read-only vs. read-write).
- A QUARANTINED record is accessible to no one until classified.

---

## 7. Data Classification and Cross-Project Sharing

Cross-project sharing of PROJECT-SPECIFIC records does NOT change their classification. A Project A record shared with Project B remains PROJECT-SPECIFIC to Project A. Project B receives time-limited or scoped access to that specific record; the record's classification does not change to GLOBAL or to Project B.

---

## 8. Data Classification and Retention

| Classification | Retention Default | Deletion Behavior |
|---------------|-------------------|-------------------|
| PROJECT-SPECIFIC | Project retention policy | Deletion invalidates search index and cache; cascades to all access records |
| GLOBAL | Global retention policy | Deletion invalidates search index and cache across all projects |
| QUARANTINED | 30 days (default) | Automatic deletion or escalation to classification review |

---

## 9. Classification and Audit

All classification events must be audited:

- Initial classification at ingestion
- Reclassification events
- Global publication approvals
- Quarantine-to-classified transitions
- Classification errors and corrections

Audit records must include: timestamp, actor, record_id, previous classification, new classification, reason, and approval reference (if applicable).

---

## 10. Out of Scope

- Automatic classification based on content analysis (future consideration only)
- Machine learning-based classification
- Dynamic reclassification based on access patterns

Classification is a manual, explicit, auditable process performed by authorized principals.

---

## 11. Checkpoint 1 Acceptance

| Criterion | Status |
|-----------|--------|
| Classification levels defined (PROJECT-SPECIFIC, GLOBAL, QUARANTINED) | PASS |
| Unknown ownership defaults to QUARANTINED, not GLOBAL | PASS |
| Global publication requires explicit approval | PASS |
| Classification metadata fields defined | PASS |
| Reclassification requires re-approval | PASS |
| Cross-project sharing does not change classification | PASS |
| Audit requirements for classification events defined | PASS |
| Alignment with ALEX-001, ALEX-008 | PASS |
