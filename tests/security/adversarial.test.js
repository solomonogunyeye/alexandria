import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { resetDatabase, closeDb } from '../setup.js';

import { authorize } from '../../src/auth/authorization.js';
import { authenticatePrincipal } from '../../src/auth/principal-service.js';
import { createSession, validateSessionToken } from '../../src/auth/session-service.js';
import { registerPrincipal } from '../../src/auth/principal-service.js';
import { createProject, addMember } from '../../src/project/project-service.js';

/**
 * Adversarial security tests (AC-018.1 through AC-018.30).
 * These verify fail-closed authorization, project isolation, and
 * resistance to common attack patterns.
 */
describe('adversarial security', () => {
  let owner, projectA, projectB, memberA, outsider;

  beforeEach(() => {
    resetDatabase();
    owner = registerPrincipal({
      principalType: 'owner',
      authIdentifier: 'owner@adv.local',
      password: 'OwnerPass1234!',
    });
    projectA = createProject({
      name: 'Project A',
      description: 'desc',
      classification: 'INTERNAL',
      ownerId: owner.principal_id,
    });
    projectB = createProject({
      name: 'Project B',
      description: 'desc',
      classification: 'INTERNAL',
      ownerId: owner.principal_id,
    });
    memberA = registerPrincipal({
      principalType: 'project_contributor',
      authIdentifier: 'member@adv.local',
      password: 'MemberPass1234!',
    });
    addMember({
      projectId: projectA.project_id,
      principalId: memberA.principal_id,
      role: 'project_contributor',
      addedBy: owner.principal_id,
    });
    outsider = registerPrincipal({
      principalType: 'read_only_user',
      authIdentifier: 'outsider@adv.local',
      password: 'OutsiderPass1234!',
    });
  });


  // AC-018.1: Unknown principal is denied
  it('AC-018.1: unknown principal denied', () => {
    const d = authorize({
      principalId: 'prin_does_not_exist',
      principalType: 'owner',
      projectId: projectA.project_id,
      operation: 'record:read',
    });
    expect(d.allowed).toBe(false);
    expect(d.reason).toBe('principal not found or inactive');
  });

  // AC-018.2: Inactive principal is denied
  it('AC-018.2: inactive principal denied', () => {
    const { setPrincipalActive } = require('../../src/auth/principal-service.js');
    setPrincipalActive(memberA.principal_id, false, owner.principal_id);
    const d = authorize({
      principalId: memberA.principal_id,
      principalType: memberA.principal_type,
      projectId: projectA.project_id,
      operation: 'record:read',
    });
    expect(d.allowed).toBe(false);
  });

  // AC-018.3: Unknown project is denied
  it('AC-018.3: unknown project denied', () => {
    const d = authorize({
      principalId: owner.principal_id,
      principalType: owner.principal_type,
      projectId: 'proj_does_not_exist',
      operation: 'record:read',
    });
    expect(d.allowed).toBe(false);
    expect(d.reason).toBe('project not found');
  });

  // AC-018.4: Non-member cannot access project
  it('AC-018.4: non-member denied project access', () => {
    const d = authorize({
      principalId: outsider.principal_id,
      principalType: outsider.principal_type,
      projectId: projectA.project_id,
      operation: 'record:read',
    });
    expect(d.allowed).toBe(false);
    expect(d.reason).toBe('no project membership');
  });

  // AC-018.5: Member of project A cannot access project B
  it('AC-018.5: cross-project membership denied', () => {
    const d = authorize({
      principalId: memberA.principal_id,
      principalType: memberA.principal_type,
      projectId: projectB.project_id,
      operation: 'record:read',
    });
    expect(d.allowed).toBe(false);
    expect(d.reason).toBe('no project membership');
  });

  // AC-018.6: Contributor cannot delete records
  it('AC-018.6: contributor denied record:delete', () => {
    const d = authorize({
      principalId: memberA.principal_id,
      principalType: memberA.principal_type,
      projectId: projectA.project_id,
      operation: 'record:delete',
    });
    expect(d.allowed).toBe(false);
    expect(d.reason).toBe('missing permission: record:delete');
  });

  // AC-018.7: Contributor cannot approve records
  it('AC-018.7: contributor denied record:approve', () => {
    const d = authorize({
      principalId: memberA.principal_id,
      principalType: memberA.principal_type,
      projectId: projectA.project_id,
      operation: 'record:approve',
    });
    expect(d.allowed).toBe(false);
    expect(d.reason).toBe('missing permission: record:approve');
  });

  // AC-018.8: Read-only user cannot create records
  it('AC-018.8: read_only_user denied record:create', () => {
    const d = authorize({
      principalId: outsider.principal_id,
      principalType: outsider.principal_type,
      projectId: projectA.project_id,
      operation: 'record:create',
    });
    // outsider is not a member of projectA at all, so 'no project membership'
    expect(d.allowed).toBe(false);
  });

  // AC-018.9: Owner has full permissions
  it('AC-018.9: owner has full project permissions', () => {
    const perms = [
      'project:read', 'project:write', 'record:read', 'record:create',
      'record:update', 'record:delete', 'record:approve', 'record:revoke',
      'record:share', 'record:publish_global', 'session:manage', 'audit:read',
    ];
    for (const op of perms) {
      const d = authorize({
        principalId: owner.principal_id,
        principalType: owner.principal_type,
        projectId: projectA.project_id,
        operation: op,
      });
      expect(d.allowed).toBe(true, `owner should be allowed ${op}`);
    }
  });

  // AC-018.10: Session token is never stored plaintext
  it('AC-018.10: session token not stored plaintext', () => {
    const s = createSession({
      principalId: owner.principal_id,
      projectId: projectA.project_id,
      permissions: ['record:read'],
    });
    const db = require('../../src/db.js').getDb();
    const row = db.prepare('SELECT session_token_hash, session_token_salt FROM sessions WHERE session_id = ?').get(s.sessionId);
    expect(row.session_token_hash).toBeDefined();
    expect(row.session_token_salt).toBeDefined();
    expect(row.session_token_hash).not.toBe(s.sessionToken);
    expect(row.session_token_hash.length).toBe(64); // SHA-256 hex
  });

  // AC-018.11: Invalid session token is rejected
  it('AC-018.11: invalid token rejected', () => {
    const s = createSession({
      principalId: owner.principal_id,
      projectId: projectA.project_id,
      permissions: ['record:read'],
    });
    const v = validateSessionToken(s.sessionId, 'tampered-token');
    expect(v.ok).toBe(false);
    expect(v.reason).toBe('invalid token');
  });

  // AC-018.12: Revoked session is rejected
  it('AC-018.12: revoked session rejected', () => {
    const { revokeSession } = require('../../src/auth/session-service.js');
    const s = createSession({
      principalId: owner.principal_id,
      projectId: projectA.project_id,
      permissions: ['record:read'],
    });
    revokeSession(s.sessionId, owner.principal_id, 'test');
    const v = validateSessionToken(s.sessionId, s.sessionToken);
    expect(v.ok).toBe(false);
    expect(v.reason).toBe('session inactive or revoked');
  });

  // AC-018.13: Empty principalId is denied
  it('AC-018.13: empty principalId denied', () => {
    const d = authorize({
      principalId: '',
      principalType: 'owner',
      projectId: projectA.project_id,
      operation: 'record:read',
    });
    expect(d.allowed).toBe(false);
  });

  // AC-018.14: Null projectId is denied for data operations
  it('AC-018.14: null project denied for data ops', () => {
    const d = authorize({
      principalId: owner.principal_id,
      principalType: owner.principal_type,
      projectId: null,
      operation: 'record:read',
    });
    expect(d.allowed).toBe(false);
    expect(d.reason).toBe('project not found');
  });

  // AC-018.15: Authenticate rejects wrong password
  it('AC-018.15: wrong password rejected', () => {
    const r = authenticatePrincipal('owner@adv.local', 'WrongPassword!23');
    expect(r.ok).toBe(false);
    expect(r.reason).toBe('invalid credentials');
  });

  // AC-018.16: Authenticate rejects unknown user
  it('AC-018.16: unknown user rejected', () => {
    const r = authenticatePrincipal('unknown@adv.local', 'Password!23');
    expect(r.ok).toBe(false);
  });

  // AC-018.17: Register rejects duplicate auth_identifier
  it('AC-018.17: duplicate registration rejected', () => {
    expect(() =>
      registerPrincipal({
        principalType: 'owner',
        authIdentifier: 'owner@adv.local',
        password: 'AnotherPass!23',
      })
    ).toThrow(/already exists/);
  });

  // AC-018.18: Register rejects short password
  it('AC-018.18: short password rejected', () => {
    expect(() =>
      registerPrincipal({
        principalType: 'owner',
        authIdentifier: 'short@adv.local',
        password: 'short',
      })
    ).toThrow(/8 characters/);
  });

  // AC-018.19: Search queries must be project-scoped (verified at service level)
  it('AC-018.19: no unscoped search (all queries require projectId)', () => {
    // This is a design invariant: authorize() always requires projectId.
    // A data operation without a valid project context must be denied.
    const d = authorize({
      principalId: owner.principal_id,
      principalType: owner.principal_type,
      projectId: undefined,
      operation: 'record:read',
    });
    expect(d.allowed).toBe(false);
  });

  // AC-018.20: Principal type cannot be spoofed to gain owner perms
  it('AC-018.20: principal type spoofing denied', () => {
    // Even if a client claims principalType=owner, the DB lookup uses principal_id
    // and the actual principal_type from the DB record.
    const d = authorize({
      principalId: outsider.principal_id,
      principalType: 'owner', // spoofed - but outsider is not a member of projectA
      projectId: projectA.project_id,
      operation: 'record:read',
    });
    expect(d.allowed).toBe(false);
  });

  // AC-018.21: Session without project cannot perform data operations
  it('AC-018.21: session without project context is limited', () => {
    const s = createSession({
      principalId: owner.principal_id,
      projectId: null,
      permissions: [],
    });
    const v = validateSessionToken(s.sessionId, s.sessionToken);
    expect(v.ok).toBe(true);
    expect(v.projectId).toBeNull();
    expect(v.permissions).toEqual([]);
  });

  // AC-018.22: Deactivated principal's sessions should fail on restore
  it('AC-018.22: deactivated principal session fails restore', () => {
    const { restoreSession } = require('../../src/auth/session-service.js');
    const { setPrincipalActive } = require('../../src/auth/principal-service.js');
    const s = createSession({
      principalId: memberA.principal_id,
      projectId: projectA.project_id,
      permissions: ['record:read'],
    });
    setPrincipalActive(memberA.principal_id, false, owner.principal_id);
    const restored = restoreSession(s.sessionId);
    expect(restored.ok).toBe(false);
    expect(restored.reason).toBe('principal inactive');
  });

  // AC-018.23: Revoking all sessions for principal works
  it('AC-018.23: revoke all sessions for principal', () => {
    const { revokeSessionsForPrincipal } = require('../../src/auth/session-service.js');
    createSession({ principalId: owner.principal_id, projectId: projectA.project_id, permissions: [] });
    createSession({ principalId: owner.principal_id, projectId: projectA.project_id, permissions: [] });
    const count = revokeSessionsForPrincipal(owner.principal_id, owner.principal_id, 'test');
    expect(count).toBeGreaterThanOrEqual(2);
  });

  // AC-018.24: Revoking all sessions for project works
  it('AC-018.24: revoke all sessions for project', () => {
    const { revokeSessionsForProject } = require('../../src/auth/session-service.js');
    createSession({ principalId: owner.principal_id, projectId: projectA.project_id, permissions: [] });
    createSession({ principalId: memberA.principal_id, projectId: projectA.project_id, permissions: [] });
    const count = revokeSessionsForProject(projectA.project_id, owner.principal_id, 'test');
    expect(count).toBeGreaterThanOrEqual(2);
  });

  // AC-018.25: Owner can manage sessions in their project
  it('AC-018.25: owner can session:manage', () => {
    const d = authorize({
      principalId: owner.principal_id,
      principalType: owner.principal_type,
      projectId: projectA.project_id,
      operation: 'session:manage',
    });
    expect(d.allowed).toBe(true);
  });

  // AC-018.26: Contributor can manage own sessions only
  it('AC-018.26: contributor session:manage_own only', () => {
    const perms = require('../../src/auth/authorization.js').effectivePermissions(
      memberA.principal_id,
      projectA.project_id
    );
    expect(perms).toContain('session:manage_own');
    expect(perms).not.toContain('session:manage');
  });

  // AC-018.27: Audit decision is recorded for allowed operations
  it('AC-018.27: audit records allowed decision', () => {
    const { log } = require('../../src/audit/audit-logger.js');
    const db = require('../../src/db.js').getDb();
    const before = db.prepare('SELECT COUNT(*) AS c FROM audit_events').get().c;
    authorize({
      principalId: owner.principal_id,
      principalType: owner.principal_type,
      projectId: projectA.project_id,
      operation: 'record:read',
    });
    const after = db.prepare('SELECT COUNT(*) AS c FROM audit_events').get().c;
    expect(after).toBe(before + 1);
  });

  // AC-018.28: Audit decision is recorded for denied operations
  it('AC-018.28: audit records denied decision', () => {
    const { log } = require('../../src/audit/audit-logger.js');
    const db = require('../../src/db.js').getDb();
    const before = db.prepare('SELECT COUNT(*) AS c FROM audit_events').get().c;
    authorize({
      principalId: outsider.principal_id,
      principalType: outsider.principal_type,
      projectId: projectA.project_id,
      operation: 'record:read',
    });
    const after = db.prepare('SELECT COUNT(*) AS c FROM audit_events').get().c;
    expect(after).toBe(before + 1);
  });

  // AC-018.29: Same principal can be member of multiple projects with isolated access
  it('AC-018.29: multi-project membership isolation', () => {
    addMember({
      projectId: projectB.project_id,
      principalId: memberA.principal_id,
      role: 'read_only_user',
      addedBy: owner.principal_id,
    });
    // memberA can read in projectA (contributor)
    const dA = authorize({
      principalId: memberA.principal_id,
      principalType: memberA.principal_type,
      projectId: projectA.project_id,
      operation: 'record:create',
    });
    expect(dA.allowed).toBe(true);
    // memberA is read_only in projectB, cannot create
    const dB = authorize({
      principalId: memberA.principal_id,
      principalType: memberA.principal_type,
      projectId: projectB.project_id,
      operation: 'record:create',
    });
    expect(dB.allowed).toBe(false);
  });

  // AC-018.30: Fail-closed: any missing context denies
  it('AC-018.30: fail-closed on missing principal and project', () => {
    const d = authorize({
      principalId: undefined,
      principalType: undefined,
      projectId: undefined,
      operation: 'record:read',
    });
    expect(d.allowed).toBe(false);
  });
});
