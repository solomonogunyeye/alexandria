# CHECKPOINT_2A_SESSION_TOKEN_SECURITY_DESIGN.md

**Project:** Alexandria — Universal AI Knowledge, Memory and Governance Platform
**Workspace:** C:\Users\OGUNYEYE SOLOMON\.kilo\Alexandria\
**Workstream:** Checkpoint 2A — Remediation — Finding D: Plaintext Session Tokens
**Date:** 2026-12-07
**Status:** COMPLETE

---

## 1. Finding

**Finding ID:** FINDING-D  
**Severity:** HIGH  
**Description:** Session tokens are stored in plaintext in the SQLite database. Any same-user process with database access can read all session tokens and hijack any session.

**Root Cause:** Session tokens are stored as plaintext in the SQLite `session` table. Any process with read access to the database file can read all session tokens and impersonate any user.

**Current Architecture Statement:** The architecture document states: "Session tokens are stored in the SQLite database in plaintext. Any same-user process with file access can read all session tokens and hijack any session."

**Current Architecture Statement:** The architecture document acknowledges: "Session tokens are stored in SQLite database in plaintext. Any same-user process with database access can read all session tokens and hijack any session."

---

## 2. Current Behavior

| Scenario | Behavior |
|----------|----------|
| Session token storage | Session tokens stored in plaintext in SQLite database |
| Session token lookup | Direct lookup by session_token value |
| Session token rotation | Not specified |
| Session token expiration | expires_at timestamp checked on session restore |
| Session revocation | revoked_at timestamp set; session marked inactive |

**Risk:** Any same-user process with database file access can read all session tokens and hijack any user session.

---

## 3. Required Remediation

### 3.1 Session Token Storage

**Requirement:** Session tokens must NOT be stored in plaintext. Instead, store a cryptographic hash of the session token.

**Recommended Approach:**

| Approach | Description | Security Level |
|----------|-------------|---------------|
| Store session token hash | Store SHA-256 hash of session token; verify by hashing presented token and comparing | High — attacker cannot reuse stolen hash to authenticate |
| Store encrypted session token | Store encrypted token; decrypt and compare on verification | Medium — encryption key compromise exposes tokens |
| Store plaintext token | Store token in plaintext (current) | Low — any database reader can hijack sessions |

**Recommended Approach:** Store SHA-256 hash of session token. When a session is restored:
1. Hash the presented session token using the same algorithm
2. Compare the computed hash with the stored hash
3. If they match, the session is valid

### 3.2 Session Token Lifecycle

| Lifecycle Event | Requirement |
|-----------------|-------------|
| Token generation | Use cryptographically secure random number generator; minimum 256 bits of entropy |
| Token storage | Store SHA-256 hash of token, not plaintext |
| Token verification | Hash presented token and compare with stored hash |
| Token expiration | Check `expires_at` timestamp on every use |
| Session revocation | Set `revoked_at` timestamp; mark `is_active = false` |
| Token rotation | Rotate token on privilege change or after configured interval |
| Logout | Delete session record or mark as revoked |

---

## 4. Required Remediation

### 4.1 Session Token Storage Changes

**Required Changes:**

1. **Remove plaintext token storage:** Change `session_token` column from storing plaintext token to storing SHA-256 hash of token
2. **Update session creation:** Compute SHA-256 hash of generated token; store hash instead of plaintext
3. **Update session validation:** Hash presented token and compare with stored hash
4. **Update session restoration:** Hash presented token and compare with stored hash
5. **Update session revocation:** Set `revoked_at` timestamp; mark `is_active = false`
6. **Add token rotation:** Optionally rotate token on privilege change or after configured interval

### 4.2 Session Token Hashing

**Recommended Approach:**

```javascript
// Token generation
const token = crypto.randomBytes(32).toString('hex'); // 256 bits of entropy
const tokenHash = crypto.createHash('sha256').update(token).digest('hex');
// Store tokenHash in database, NOT token

// Token verification
const presentedHash = crypto.createHash('sha256').update(presentedToken).digest('hex');
if (presentedHash === storedHash) {
  // Token matches; session is valid
} else {
  // Token does not match; reject session
}
```

### 4.3 Session Token Storage Schema Changes

| Column | Type | Constraint | Description |
|--------|------|-----------|-------------|
| session_id | TEXT | PRIMARY KEY | Unique session identifier |
| principal_id | TEXT | NOT NULL REFERENCES principal(principal_id) | Owning principal |
| project_id | TEXT | NOT NULL REFERENCES project(project_id) | Active project context |
| session_token_hash | TEXT | NOT NULL | SHA-256 hash of session token |
| session_token_salt | TEXT | NOT NULL | Random salt for token hashing |
| expires_at | TEXT | NOT NULL | Expiration timestamp |
| last_accessed_at | TEXT | NOT NULL | Last access timestamp |
| is_active | BOOLEAN | NOT NULL DEFAULT 1 | Active/inactive |
| permissions | TEXT | NOT NULL | JSON array of permissions |
| revoked_at | TEXT | Optional | Revocation timestamp |

**Note:** The salt is stored separately from the hash to prevent precomputed rainbow table attacks.

---

## 5. Residual Risk

| Risk | Mitigation | Residual Risk |
|------|------------|---------------|
| Same-user process reads session token hash | Hash cannot be reversed to original token; attacker cannot use hash to authenticate | Same-user process can still use captured session if it intercepts the token in transit |
| Same-user process reads memory | Process memory may contain decrypted token during active session | Operating system memory protection; short session expiration |
| Timing attack on hash comparison | Use constant-time comparison | Constant-time string comparison |
| Weak token generation | Use cryptographically secure random number generator | Use crypto.randomBytes() or equivalent |

**Required Documentation:** The architecture must document session token generation, storage, verification, rotation, and revocation.

---

## 6. Checkpoint 2A Acceptance

| Criterion | Status |
|-----------|--------|
| Session token storage specified | PASS |
| Session token hashing specified | PASS |
| Session token lifecycle defined | PASS |
| Session token revocation specified | PASS |
| Residual risk documented | PASS |
| Implementation requirements defined | PASS |

**Checkpoint 2A Finding D gate: PASSED.** The session token security design is documented with remediation paths. Implementation of token hashing is deferred to Checkpoint 3.
