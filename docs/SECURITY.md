# Alexandria Security Guide

## Security Architecture

Alexandria implements defense-in-depth security with multiple layers:

```
┌─────────────────────────────────────────────────────────────┐
│                    Network Layer                            │
│  TLS termination (reverse proxy) • Firewall rules           │
├─────────────────────────────────────────────────────────────┤
│                   Application Layer                         │
│  Authentication • Authorization • Session Management        │
├─────────────────────────────────────────────────────────────┤
│                    Data Layer                               │
│  Encryption at rest • Integrity verification • Audit trails │
├─────────────────────────────────────────────────────────────┤
│                   Platform Layer                            │
│  OS hardening • Principle of least privilege • Monitoring   │
└─────────────────────────────────────────────────────────────┘
```

## Authentication

### Principal Types

| Type | Description | Default Permissions |
|------|-------------|---------------------|
| `owner` | System administrator | Full system access |
| `project_admin` | Project administrator | Project management + all record ops |
| `project_contributor` | Active contributor | Record create/read/update |
| `read_only_user` | Read-only access | Record read only |
| `agent` | AI agent | Configurable per project |
| `system` | Internal system processes | Full access |

### Password Security

- Minimum 12 characters enforced
- Bcrypt with cost factor 12 (configurable)
- Passwords never logged or stored in plaintext
- Failed attempts logged for anomaly detection

### Session Management

- Cryptographically secure random tokens (256-bit)
- Tokens stored as SHA-256 hash + salt
- Constant-time comparison for validation
- Automatic expiration (8 hours default)
- Idle timeout (30 minutes default)
- Immediate revocation on:
  - Password change
  - Explicit logout
  - Admin revocation
  - Principal deactivation

### Cookie Security

```javascript
// Production settings
cookie: {
  httpOnly: true,        // No JavaScript access
  secure: true,          // HTTPS only
  sameSite: 'strict',    // CSRF protection
  path: '/',
  maxAge: 8 * 60 * 60 * 1000  // 8 hours
}
```

## Authorization

### Permission Model

Permissions are checked on **every** operation at the service layer:

```javascript
// Every service method validates permissions
async function fileRecord(params) {
  const { principalId, projectId, permissions } = getContext();
  
  // Fail-closed: no project = no access
  if (!projectId) throw new Error('No project context');
  
  // Check specific permission
  if (!permissions.includes('record:create')) {
    throw new Error('Missing record:create permission');
  }
  
  // Additional project membership check
  const isMember = await checkMembership(principalId, projectId);
  if (!isMember && principalType !== 'owner') {
    throw new Error('Not a project member');
  }
  
  // Proceed with operation...
}
```

### Permission Matrix

| Permission | Owner | Project Admin | Contributor | Read-Only | Agent |
|------------|-------|---------------|-------------|-----------|-------|
| `project:read` | ✓ | ✓ | ✓ | ✓ | ✓ |
| `project:write` | ✓ | ✓ | ✗ | ✗ | ✗ |
| `project:manage` | ✓ | ✓ | ✗ | ✗ | ✗ |
| `record:read` | ✓ | ✓ | ✓ | ✓ | ✓ |
| `record:create` | ✓ | ✓ | ✓ | ✗ | ✓* |
| `record:update` | ✓ | ✓ | ✓** | ✗ | ✓* |
| `record:delete` | ✓ | ✓ | ✗ | ✗ | ✗ |
| `record:approve` | ✓ | ✓ | ✗ | ✗ | ✗ |
| `record:revoke` | ✓ | ✓ | ✗ | ✗ | ✗ |
| `record:share` | ✓ | ✓ | ✓ | ✗ | ✓* |
| `record:publish_global` | ✓ | ✗ | ✗ | ✗ | ✗ |
| `session:manage` | ✓ | ✓ | own | ✗ | own |
| `audit:read` | ✓ | ✓ | ✗ | ✗ | ✗ |
| `backup:create` | ✓ | ✓ | ✗ | ✗ | ✗ |
| `backup:restore` | ✓ | ✗ | ✗ | ✗ | ✗ |
| `system:admin` | ✓ | ✗ | ✗ | ✗ | ✗ |
| `principal:manage` | ✓ | ✗ | ✗ | ✗ | ✗ |

* Agent permissions configurable per project
** Contributors can update own records only

### Project Isolation

**Critical**: All data access is scoped by `project_id` at the database query level:

```sql
-- Every query includes project_id filter
SELECT * FROM knowledge_records 
WHERE project_id = ? AND deleted_at IS NULL
```

No post-retrieval filtering - unauthorized data never leaves the database.

### Cross-Project Access

Controlled through explicit sharing grants:

```javascript
// Create time-limited, record-specific grant
await sharing.createGrant({
  recordId: 'rec_abc123',
  granteeId: 'prin_xyz789',
  grantType: 'time-limited',
  scope: 'record-specific',
  operations: ['read'],
  expiresAt: '2026-12-31T23:59:59Z',
  maxUses: 10
});
```

Grant types:
- `one-time` - Single use
- `time-limited` - Expires at specified time
- `record-specific` - Only specific records
- `read-only` - Read operations only

## Data Protection

### Encryption at Rest

| Data | Algorithm | Key Management |
|------|-----------|----------------|
| Knowledge content | AES-256-GCM | Per-record keys wrapped by master key |
| Backups | AES-256-GCM | Backup-specific key derived from passphrase |
| Session tokens | SHA-256 + salt | Not encrypted (hashed) |
| Passwords | Bcrypt | Not encrypted (hashed) |
| Master key | AES-256-GCM | Environment variable |

### Key Hierarchy

```
Master Key (env: ALEXANDRIA_MASTER_KEY)
├── Content Encryption Keys (per record, wrapped)
├── Backup Encryption Keys (per backup, derived)
└── Key Wrapping Keys (for key rotation)
```

### Content Integrity

Every knowledge record includes:
- SHA-256 content hash
- Content size verification
- Version chain integrity (hash linking)
- Audit log hash chain

### Audit Trail

All security-relevant operations logged:

```json
{
  "timestamp": "2026-12-12T10:00:00.000Z",
  "actorId": "prin_abc123",
  "principalType": "owner",
  "projectId": "proj_xyz789",
  "operation": "record_create",
  "authorizationDecision": "allowed",
  "targetRecordId": "rec_new456",
  "details": { "classification": "CONFIDENTIAL", "scope": "PROJECT" },
  "correlationId": "req_uuid"
}
```

Audit log integrity verified via hash chain:
```javascript
// Each entry includes hash of previous entry
entry.hash = SHA256(previousHash + entryData);
```

Verification endpoint: `GET /api/v1/audit/verify`

## Network Security

### Required Headers

```nginx
# Reverse proxy should add
X-Content-Type-Options: nosniff
X-Frame-Options: DENY
X-XSS-Protection: 1; mode=block
Referrer-Policy: strict-origin-when-cross-origin
Content-Security-Policy: default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline';
```

### Rate Limiting

Implement at reverse proxy:
```nginx
limit_req_zone $binary_remote_addr zone=api:10m rate=100r/m;
limit_req zone=api burst=200 nodelay;
```

### CORS Policy

Default: Same-origin only. Configure if needed:
```javascript
app.use(cors({
  origin: ['https://alexandria.example.com'],
  credentials: true
}));
```

## Threat Model

### STRIDE Analysis

| Threat | Mitigation |
|--------|------------|
| **Spoofing** | Strong authentication, session validation, certificate pinning |
| **Tampering** | AES-GCM encryption, audit hash chain, signed releases |
| **Repudiation** | Immutable audit log, hash chain, correlation IDs |
| **Information Disclosure** | Project-scoped queries, encryption at rest, least privilege |
| **Denial of Service** | Rate limiting, query timeouts, resource limits |
| **Elevation of Privilege** | Fail-closed authorization, principal type validation |

### Attack Surface

| Component | Exposure | Mitigation |
|-----------|----------|------------|
| REST API | Network | Auth required, rate limited, input validation |
| Web UI | Browser | CSP, CSRF tokens, XSS prevention |
| MCP Server | Stdio/Network | Session token auth, same authorization |
| CLI | Local | File permissions, no network exposure |
| Database | Local file | OS permissions, encryption at rest |

## Secure Deployment Checklist

### Pre-Deployment

- [ ] Generate unique `ALEXANDRIA_MASTER_KEY` (64 hex chars)
- [ ] Set `ALEXANDRIA_COOKIE_SECURE=true`
- [ ] Set `ALEXANDRIA_COOKIE_SAME_SITE=strict`
- [ ] Configure TLS termination (valid certificates)
- [ ] Set up reverse proxy with security headers
- [ ] Configure firewall (allow only proxy port)
- [ ] Disable unnecessary services on host
- [ ] Create dedicated service account (non-root)
- [ ] Set up log forwarding to SIEM
- [ ] Configure automated backups
- [ ] Test backup restoration

### Post-Deployment

- [ ] Verify health endpoint returns healthy
- [ ] Test authentication flow
- [ ] Verify project isolation (create two projects, verify no cross-access)
- [ ] Test audit log integrity
- [ ] Run security test suite: `npm run test:security`
- [ ] Configure monitoring alerts
- [ ] Document incident response procedures

### Ongoing

- [ ] Monthly: Rotate master key (with re-encryption)
- [ ] Weekly: Verify backup integrity
- [ ] Daily: Monitor audit logs for anomalies
- [ ] Quarterly: Penetration testing
- [ ] Annually: Full security review

## Incident Response

### Suspected Breach

1. **Isolate**: Block network access, revoke all sessions
   ```bash
   # Revoke all sessions for all principals
   sqlite3 data/alexandria.db "UPDATE sessions SET is_active=0, revoked_at=datetime('now');"
   ```

2. **Assess**: Check audit logs for unauthorized access
   ```bash
   # Query recent audit events
   sqlite3 data/alexandria.db "SELECT * FROM audit_log ORDER BY timestamp DESC LIMIT 100;"
   ```

3. **Contain**: Change master key, re-encrypt content
   ```bash
   # Generate new key, update .env, run re-encryption script
   ```

4. **Recover**: Restore from clean backup if needed
4. **Review**: Post-incident analysis, update controls

### Compromised Principal

```bash
# Deactivate principal
sqlite3 data/alexandria.db "UPDATE principals SET is_active=0 WHERE principal_id='prin_compromised';"

# Revoke all sessions
sqlite3 data/alexandria.db "UPDATE sessions SET is_active=0, revoked_at=datetime('now') WHERE principal_id='prin_compromised';"
```

### Data Exfiltration

1. Check audit logs for bulk export patterns
2. Verify backup integrity
3. Rotate all encryption keys
4. Notify affected parties per policy

## Compliance Considerations

### Data Retention

- Configure per-project retention policies
- Automated cleanup of expired records (planned)
- Legal hold support via `lifecycle_status: LEGAL_HOLD`

### Data Subject Rights

- Right to access: `GET /api/v1/knowledge?owner_id=<id>`
- Right to rectification: `PATCH /api/v1/knowledge/<id>`
- Right to erasure: `DELETE /api/v1/knowledge/<id>` (soft delete)
- Right to portability: Backup/restore or export API (planned)

### Audit Requirements

- All access logged with principal identity
- Immutable audit trail with hash chain
- Retention: 7 years default (configurable)

## Security Testing

### Automated Tests

```bash
# Run security-focused tests
npm run test:security

# Run all tests
npm test
```

### Manual Testing

1. **Authentication bypass attempts**
   - Access API without session
   - Use expired/invalid tokens
   - Try session fixation

2. **Authorization bypass attempts**
   - Access other projects' data
   - Escalate privileges via parameter tampering
   - Test cross-project sharing grants

3. **Input validation**
   - SQL injection in search queries
   - XSS in record content
   - Path traversal in file operations

4. **Encryption verification**
   - Verify content encrypted at rest
   - Verify backup encryption
   - Verify key derivation

## Vulnerability Disclosure

Report security vulnerabilities to: security@alexandria.example.com

Include:
- Description of vulnerability
- Steps to reproduce
- Potential impact
- Suggested fix (if any)

We aim to acknowledge within 48 hours and provide timeline for fix.