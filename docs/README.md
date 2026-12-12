# Alexandria Documentation Index

## Core Documentation

| Document | Description | Audience |
|----------|-------------|----------|
| [INSTALLATION.md](./INSTALLATION.md) | Complete installation guide | All users |
| [CONFIGURATION.md](./CONFIGURATION.md) | Configuration reference | Admins, DevOps |
| [BACKUP_RECOVERY.md](./BACKUP_RECOVERY.md) | Backup and recovery procedures | Admins |
| [AI_INTEGRATIONS.md](./AI_INTEGRATIONS.md) | AI platform integration guide | Developers, AI Engineers |
| [SECURITY.md](./SECURITY.md) | Security architecture and practices | Security, Admins |
| [OPERATIONS.md](./OPERATIONS.md) | Daily/weekly/monthly operations | Admins, SRE |
| [TROUBLESHOOTING.md](./TROUBLESHOOTING.md) | Common issues and solutions | All users |

## Quick Links

### Getting Started
1. [Install Alexandria](./INSTALLATION.md#quick-start)
2. [Configure Environment](./CONFIGURATION.md#environment-specific-configuration)
3. [Create First Admin](./INSTALLATION.md#first-time-setup)
4. [Create First Project](./INSTALLATION.md#create-first-project)

### For AI Engineers
- [Integration Quick Start](./AI_INTEGRATIONS.md#quick-start-custom-adapter)
- [Platform Adapters](./AI_INTEGRATIONS.md#platform-specific-adapters)
- [MCP Integration](./AI_INTEGRATIONS.md#mcp-model-context-protocol-integration)
- [Complete Agent Workflow](./AI_INTEGRATIONS.md#example-complete-agent-workflow)

### For Administrators
- [Daily Operations](./OPERATIONS.md#daily-operations)
- [Backup Procedures](./BACKUP_RECOVERY.md#creating-backups)
- [Security Hardening](./SECURITY.md#secure-deployment-checklist)
- [Monitoring](./OPERATIONS.md#monitoring-and-alerting)

### For Developers
- [API Reference](./INSTALLATION.md#verification) (OpenAPI at `/api/v1/openapi.json`)
- [CLI Commands](./TROUBLESHOOTING.md#cli-issues)
- [Database Schema](./INSTALLATION.md#directory-structure)

## Architecture Overview

```
┌─────────────────────────────────────────────────────────────────┐
│                      Alexandria System                          │
├─────────────────────────────────────────────────────────────────┤
│  ┌─────────────┐  ┌─────────────┐  ┌─────────────┐             │
│  │   Web UI    │  │  REST API   │  │   MCP       │             │
│  │  (Public)   │  │  (/api/v1)  │  │  (Stdio)    │             │
│  └──────┬──────┘  └──────┬──────┘  └──────┬──────┘             │
│         │                │                │                    │
│         └────────────────┼────────────────┘                    │
│                          ▼                                     │
│              ┌───────────────────────┐                         │
│              │   Authorization       │                         │
│              │   (Project-scoped)    │                         │
│              └───────────┬───────────┘                         │
│                          ▼                                     │
│         ┌────────────────┼────────────────┐                    │
│         ▼                ▼                ▼                    │
│  ┌─────────────┐  ┌─────────────┐  ┌─────────────┐             │
│  │  Knowledge  │  │   Project   │  │   Session   │             │
│  │  Management │  │  Management │  │  Management │             │
│  └──────┬──────┘  └──────┬──────┘  └──────┬──────┘             │
│         │                │                │                    │
│         └────────────────┼────────────────┘                    │
│                          ▼                                     │
│              ┌───────────────────────┐                         │
│              │   SQLite Database     │                         │
│              │   (WAL mode, FK on)   │                         │
│              └───────────────────────┘                         │
└─────────────────────────────────────────────────────────────────┘
```

## Key Concepts

### Project-Scoped Isolation
All data access requires explicit `project_id`. No cross-project leakage possible at the database level.

### Knowledge Lifecycle
```
INGESTED → CLASSIFICATION_PENDING → CLASSIFIED → UNDER_REVIEW 
    → APPROVED → ACTIVE → SUPERSEDED → REVOKED → ARCHIVED
         ↘ QUARANTINED (any state)
```

### Session Continuity
Agents create handovers (`SESSION-HANDOVER` records) to preserve context across sessions.

### Security Model
- **Fail-closed**: No project = no access
- **Project-scoped queries**: Authorization at database level
- **Audit trail**: Hash-chained immutable logs
- **Encryption**: AES-256-GCM for content and backups

## Version Compatibility

| Alexandria | Node.js | better-sqlite3 | MCP SDK |
|------------|---------|----------------|---------|
| 0.1.x      | 20+     | 13+            | 1.0+    |

## Release Information

- **Current Version**: 0.1.0
- **Release Date**: 2026-12-12
- **License**: MIT
- **Repository**: https://github.com/solomonogunyeye/alexandria

## Contributing

1. Fork repository
2. Create feature branch
3. Add tests for new functionality
4. Ensure all tests pass: `npm test`
5. Run security tests: `npm run test:security`
6. Submit pull request

## Support

- **Documentation**: This directory
- **API Docs**: `/api/v1/openapi.json` (when server running)
- **Health Check**: `/api/v1/health`
- **Security Issues**: security@alexandria.example.com