import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { resetDatabase, closeDb } from '../setup.js';

import {
  createSession,
  validateSessionToken,
  restoreSession,
  revokeSession,
  revokeSessionsForPrincipal,
  revokeSessionsForProject,
} from '../../src/auth/session-service.js';
import { registerPrincipal } from '../../src/auth/principal-service.js';
import { createProject } from '../../src/project/project-service.js';

describe('session-service', () => {
  let principal;
  let project;

  beforeEach(() => {
    resetDatabase();
    principal = registerPrincipal({
      principalType: 'owner',
      authIdentifier: 'owner@test.local',
      password: 'OwnerPass1234!',
    });
    project = createProject({
      name: 'Test Project',
      description: 'desc',
      classification: 'INTERNAL',
      ownerId: principal.principal_id,
    });
  });


  it('creates a session and returns token once', () => {
    const s = createSession({
      principalId: principal.principal_id,
      projectId: project.project_id,
      permissions: ['record:read', 'record:create'],
    });
    expect(s.sessionId).toMatch(/^sess_/);
    expect(s.sessionToken).toBeDefined();
    expect(s.expiresAt).toBeDefined();
    expect(s.principal.principalId).toBe(principal.principal_id);
    expect(s.project.project_id).toBe(project.project_id);
    expect(s.permissions).toContain('record:read');
  });

  it('validates a session token', () => {
    const s = createSession({
      principalId: principal.principal_id,
      projectId: project.project_id,
      permissions: ['record:read'],
    });
    const valid = validateSessionToken(s.sessionId, s.sessionToken);
    expect(valid.ok).toBe(true);
    expect(valid.principalId).toBe(principal.principal_id);
    expect(valid.projectId).toBe(project.project_id);
  });

  it('rejects invalid token', () => {
    const s = createSession({
      principalId: principal.principal_id,
      projectId: project.project_id,
      permissions: ['record:read'],
    });
    const invalid = validateSessionToken(s.sessionId, 'not-a-real-token');
    expect(invalid.ok).toBe(false);
    expect(invalid.reason).toBe('invalid token');
  });

  it('rejects unknown session id', () => {
    const invalid = validateSessionToken('sess_00000000-0000-0000-0000-000000000000', 'token');
    expect(invalid.ok).toBe(false);
    expect(invalid.reason).toBe('session not found');
  });

  it('restores a session (cookie path)', () => {
    const s = createSession({
      principalId: principal.principal_id,
      projectId: project.project_id,
      permissions: ['record:read'],
    });
    const restored = restoreSession(s.sessionId);
    expect(restored.ok).toBe(true);
    expect(restored.sessionId).toBe(s.sessionId);
    expect(restored.permissions).toContain('record:read');
  });

  it('revokes a session', () => {
    const s = createSession({
      principalId: principal.principal_id,
      projectId: project.project_id,
      permissions: ['record:read'],
    });
    const revoked = revokeSession(s.sessionId, principal.principal_id, 'test');
    expect(revoked).toBe(true);
    const valid = validateSessionToken(s.sessionId, s.sessionToken);
    expect(valid.ok).toBe(false);
    expect(valid.reason).toBe('session inactive or revoked');
  });

  it('revokes all sessions for a principal', () => {
    createSession({ principalId: principal.principal_id, projectId: project.project_id, permissions: [] });
    createSession({ principalId: principal.principal_id, projectId: project.project_id, permissions: [] });
    const count = revokeSessionsForPrincipal(principal.principal_id, principal.principal_id, 'test');
    expect(count).toBe(2);
  });

  it('revokes all sessions for a project', () => {
    createSession({ principalId: principal.principal_id, projectId: project.project_id, permissions: [] });
    const count = revokeSessionsForProject(project.project_id, principal.principal_id, 'test');
    expect(count).toBe(1);
  });

  it('session without project context still validates', () => {
    const s = createSession({
      principalId: principal.principal_id,
      projectId: null,
      permissions: [],
    });
    const valid = validateSessionToken(s.sessionId, s.sessionToken);
    expect(valid.ok).toBe(true);
    expect(valid.projectId).toBeNull();
  });
});
