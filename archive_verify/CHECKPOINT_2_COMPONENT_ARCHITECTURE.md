# CHECKPOINT_2_COMPONENT_ARCHITECTURE.md

**Project:** Alexandria — Universal AI Knowledge, Memory and Governance Platform
**Workspace:** C:\Users\OGUNYEYE SOLOMON\.kilo\Alexandria\
**Workstream:** Checkpoint 2C — Logical Architecture
**Date:** 2026-12-07
**Status:** COMPLETE

---

## 1. Component Architecture Diagram

```mermaid
graph TD
    %% External actors
    U[User / Developer]
    A[AI Agent]
    
    %% Alexandria application boundary
    subgraph Alexandria["Alexandria Application"]
        subgraph API["API Layer"]
            HTTP[HTTP Server]
            MCP[MCP Adapter]
            CLI[CLI Entry Point]
        end
        
        subgraph Auth["Authorization Engine"]
            AuthZ[AuthZ Engine]
            PrincipalSvc[Principal Service]
            ProjectSvc[Project Service]
            Policy[Policy Engine]
        end
        
        subgraph Knowledge["Knowledge Layer"]
            Ingest[Ingestion Pipeline]
            Store[Knowledge Store]
            Search[Search Engine]
            Index[Search Index FTS5]
        end
        
        subgraph Session["Session & Handover"]
            SessionMgr[Session Manager]
            Handover[Handover Builder]
        end
        
        subgraph Audit["Audit & Integrity"]
            AuditLog[Audit Logger]
            Integrity[Integrity Checker]
            Backup[Backup Manager]
        end
        
        subgraph DB["SQLite Database"]
            DB[(knowledge.db)]
        end
    end
    
    %% Data flows
    U -->|HTTP/CLI| API
    A -->|MCP/HTTP/CLI| API
    API --> AuthZ
    AuthZ --> PrincipalSvc
    AuthZ --> ProjectSvc
    AuthZ --> Policy
    AuthZ --> Store
    Store --> DB
    Ingest --> Store
    Search --> DB
    SessionMgr --> DB
    Handover --> Store
    AuditLog --> DB
    Integrity --> DB
    Backup --> DB
    
    %% Style classes
    classDef external fill:#e1f5fe,stroke:#01579b,stroke-width:2px
    classDef gateway:#fff3e0,stroke:#e65100,stroke-width:2px
    classDef core:#e8f5e9,stroke:#1b5e20,stroke-width:2px
    classDef data:#f3e5f5,stroke:#4a148c,stroke-width:2px
    
    class U,A external
    class HTTP,MCP,CLI gateway
    class AuthZ,PrincipalSvc,ProjectSvc,Policy,Ingest,Store,Search,Index,SessionMgr,Handover,AuditLog,Integrity,Backup core
    class DB data
```

---

## 2. Component Inventory

| Component | Responsibility | Technology | Inputs | Outputs | Security Boundary |
|-----------|---------------|------------|--------|---------|-------------------|
| HTTP Server | REST API endpoints | Node.js (http module) | HTTP requests | JSON responses | Authorization enforced |
| MCP Adapter | Model Context Protocol adapter | Node.js (@model-context-protocol) | MCP requests | MCP responses | Authorization enforced |
| CLI Entry Point | Command-line interface | Node.js (process.argv) | CLI commands | Text/JSON output | Authorization enforced |
| Authorization Engine | Access control decisions | Node.js | Principal + project + resource | Allow/Deny decision | Core security boundary |
| Principal Service | Identity validation | Node.js | Principal credentials | Principal object | Security boundary |
| Project Service | Project validation | Node.js | Project ID | Project object | Security boundary |
| Policy Engine | Policy evaluation | Node.js | Policy rules + context | Allow/Deny | Security boundary |
| Ingestion Pipeline | Knowledge intake | Node.js | Files, manifests | Staged records | Input validation |
| Knowledge Store | CRUD operations | Node.js (better-sqlite3) | SQL queries | Query results | Path containment enforced |
| Search Engine | Full-text search | SQLite FTS5 | Search queries | Search results | Project-scoped queries |
| Session Manager | Session lifecycle | Node.js (SQLite) | Session operations | Session objects | Revalidation on restore |
| Handover Builder | Knowledge handovers | Node.js | Session data | Handover records | Project-scoped |
| Audit Logger | Security audit logging | Node.js (SQLite) | Audit events | Persistent events | Append-only |
| Integrity Checker | Content integrity | Node.js (crypto) | Content + hash | Verification result | Cryptographic verification |
| Backup Manager | Backup/restore | Node.js (fs) | Backup operations | Backup files | Ownership preserved |
| SQLite Database | Persistent storage | SQLite 3.45.1 | SQL queries | Query results | File-level permissions |

---

## 3. Component Responsibilities

### 3.1 API Layer Components

| Component | Responsibility | Security Consideration |
|-----------|---------------|------------------------|
| HTTP Server | RESTful API for knowledge operations | All endpoints require authentication and authorization |
| MCP Adapter | Model Context Protocol for AI agents | Agent identity validated; project context enforced |
| CLI Entry Point | Command-line operations | User authentication; project context from session |

### 3.2 Authorization Engine Components

| Component | Responsibility | Security Consideration |
|-----------|---------------|------------------------|
| Authorization Engine | Central authorization decision point | All requests pass through; no bypass |
| Principal Service | Identity validation | Server-side validation; client-provided identity not trusted |
| Project Service | Project context validation | Project existence and status verified |
| Policy Engine | Policy rule evaluation | Rules stored in database; changes audited |

### 3.3 Knowledge Layer Components

| Component | Responsibility | Security Consideration |
|-----------|---------------|------------------------|
| Ingestion Pipeline | File parsing, manifest generation | Content scanned; path containment enforced |
| Knowledge Store | CRUD operations on knowledge records | All queries include project_id filter |
| Search Engine | Full-text and metadata search | Search scoped to authorized projects |
| Search Index | FTS5 index management | Index rebuilt per-project; no cross-project leakage |

### 3.4 Session & Handover Components

| Component | Responsibility | Security Consideration |
|-----------|---------------|------------------------|
| Session Manager | Session lifecycle management | Permissions revalidated on restore |
| Handover Builder | Knowledge handover creation | Only authorized content included |

### 3.5 Audit & Integrity Components

| Component | Responsibility | Security Consideration |
|-----------|---------------|------------------------|
| Audit Logger | Security event logging | Append-only; secrets not logged |
| Integrity Checker | Content hash verification | SHA-256 hashes verified on read |
| Backup Manager | Backup and restore operations | Ownership and permissions preserved |

---

## 4. Component Interaction Patterns

### 4.1 Knowledge Retrieval Flow

```
Client Request → HTTP Server → Authorization Engine → 
  Principal Service (validate identity) →
  Project Service (validate project context) →
  Policy Engine (evaluate access policy) →
  Knowledge Store (SQL query with project filter) →
  Search Engine (FTS5 within project scope) →
  HTTP Server (JSON response) → Client
```

### 4.2 Knowledge Ingestion Flow

```
File Upload → Ingestion Pipeline →
  Content Parsing →
  Provenance Recording →
  Content Hash Calculation →
  Duplicate Detection →
  Quarantine Check (unknown ownership) →
  Approval Gate (if required) →
  Knowledge Store (insert record) →
  Search Index Update →
  Audit Log (ingestion event)
```

### 4.3 Cross-Project Sharing Flow

```
Share Request → Authorization Engine →
  Source Project Validation →
  Target Project Validation →
  Approval Workflow (if required) →
  Sharing Grant Creation →
  Audit Log (sharing event) →
  Target Project Access (scoped)
```

---

## 5. Component Dependencies

| Component | Depends On | Dependency Type |
|-----------|------------|-----------------|
| HTTP Server | Authorization Engine | Runtime dependency |
| MCP Adapter | Authorization Engine | Runtime dependency |
| CLI Entry Point | Authorization Engine | Runtime dependency |
| Authorization Engine | Principal Service | Runtime dependency |
| Authorization Engine | Project Service | Runtime dependency |
| Authorization Engine | Policy Engine | Runtime dependency |
| Knowledge Store | SQLite Database | Runtime dependency |
| Search Engine | SQLite Database | Runtime dependency |
| Session Manager | SQLite Database | Runtime dependency |
| Handover Builder | Knowledge Store | Runtime dependency |
| Audit Logger | SQLite Database | Runtime dependency |
| Integrity Checker | Knowledge Store | Runtime dependency |
| Backup Manager | SQLite Database | Runtime dependency |

---

## 6. Component Interface Contracts

### 6.1 Authorization Engine Interface

```
Input:  { principalId, projectId, resourceId, operation, context }
Output: { allowed: boolean, reason?: string, scope?: Scope }
```

### 6.2 Knowledge Store Interface

```
Input:  { projectId, operation, recordId?, data?, filters? }
Output: { success: boolean, records?: Record[], error?: string }
```

### 6.3 Search Engine Interface

```
Input:  { projectId, query, filters?, limit?, offset? }
Output: { results: Record[], total: boolean, hasMore: boolean }
```

### 6.4 Session Manager Interface

```
Input:  { sessionId, principalId, projectId, operation, data? }
Output: { session: Session, permissions: Permission[], error?: string }
```

---

## 7. Component Constraints

| Constraint | Description | Affected Components |
|------------|-------------|---------------------|
| No cross-project data leakage | All queries include project_id filter | Knowledge Store, Search Engine, Session Manager |
| Authorization before data access | All requests pass through Authorization Engine | All components |
| Audit every security event | All access decisions logged | Authorization Engine, Knowledge Store |
| Fail-closed on authorization failure | Deny by default | Authorization Engine |
| Content integrity verified on read | SHA-256 hash comparison | Integrity Checker, Knowledge Store |
| Backup preserves ownership | Backup/restore maintains project_id | Backup Manager, Knowledge Store |

---

## 8. Checkpoint 2C Acceptance

| Criterion | Status |
|-----------|--------|
| Component inventory covers all requirements | PASS |
| Component responsibilities defined | PASS |
| Component interfaces specified | PASS |
| Security boundaries identified | PASS |
| Data flows documented | PASS |
| Technology alignment with Checkpoint 2B | PASS |
| Same-user limitation acknowledged | PASS |
