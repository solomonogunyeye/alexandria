import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { resetDatabase, closeDb } from '../setup.js';

import { authorize, authorizeRecordAccess, effectivePermissions } from '../../src/auth/authorization.js';
import { registerPrincipal, setPrincipalActive } from '../../src/auth/principal-service.js';
import { createProject, addMember } from '../../src/project/project-service.js';

describe('authorization', () => {
  let owner, project, member;

  beforeEach(() => {
    resetDatabase();
    owner = registerPrincipal({
      principalType: 'owner',
      authIdentifier: 'owner@auth.local',
      password: 'OwnerPass1234!',
    });
    project = createProject({
      name: 'Auth Project',
      description: 'desc',
      classification: 'INTERNAL',
      ownerId: owner.principal_id,
    });
    member = registerPrincipal({
      principalType: 'project_contributor',
      authIdentifier: 'member@auth.local',
      password: 'MemberPass1234!',
    });
    addMember({
      projectId: project.project_id,
      principalId: member.principal_id,
      role: 'project_contributor',
      addedBy: owner.principal_id,
    });
  });


  it('owner has all permissions in a project', () => {
    const perms = effectivePermissions(owner.principal_id, project.project_id);
    expect(perms).toContain('project:write');
    expect(perms).toContain('record:create');
    expect(perms).toContain('record:delete');
    expect(perms).toContain('audit:read');
  });

  it('contributor has contributor permissions', () => {
    const perms = effectivePermissions(member.principal_id, project.project_id);
    expect(perms).toContain('record:read');
    expect(perms).toContain('record:create');
    expect(perms).toContain('record:update');
    expect(perms).not.toContain('record:delete');
    expect(perms).not.toContain('record:approve');
  });

  it('non-member has no permissions', () => {
    const outsider = registerPrincipal({
      principalType: 'read_only_user',
      authIdentifier: 'outsider@auth.local',
      password: 'OutPass1234!',
    });
    const perms = effectivePermissions(outsider.principal_id, project.project_id);
    expect(perms.length).toBe(0);
  });

  it('authorize() allows owner for project:write', () => {
    const decision = authorize({
      principalId: owner.principal_id,
      principalType: owner.principal_type,
      projectId: project.project_id,
      operation: 'project:write',
    });
    expect(decision.allowed).toBe(true);
    expect(decision.reason).toBe('authorized');
  });

  it('authorize() denies inactive principal', () => {
    setPrincipalActive(member.principal_id, false, owner.principal_id);
    const decision = authorize({
      principalId: member.principal_id,
      principalType: member.principal_type,
      projectId: project.project_id,
      operation: 'record:read',
    });
    expect(decision.allowed).toBe(false);
    expect(decision.reason).toBe('principal not found or inactive');
  });

  it('authorize() denies unknown principal', () => {
    const decision = authorize({
      principalId: 'prin_nonexistent',
      principalType: 'owner',
      projectId: project.project_id,
      operation: 'record:read',
    });
    expect(decision.allowed).toBe(false);
    expect(decision.reason).toBe('principal not found or inactive');
  });

  it('authorize() denies unknown project', () => {
    const decision = authorize({
      principalId: owner.principal_id,
      principalType: owner.principal_type,
      projectId: 'proj_nonexistent',
      operation: 'record:read',
    });
    expect(decision.allowed).toBe(false);
    expect(decision.reason).toBe('project not found');
  });

  it('authorize() denies missing permission', () => {
    const decision = authorize({
      principalId: member.principal_id,
      principalType: member.principal_type,
      projectId: project.project_id,
      operation: 'record:delete',
    });
    expect(decision.allowed).toBe(false);
    expect(decision.reason).toBe('missing permission: record:delete');
  });

  it('authorize() denies no project membership', () => {
    const outsider = registerPrincipal({
      principalType: 'read_only_user',
      authIdentifier: 'no-member@auth.local',
      password: 'NomPass1234!',
    });
    const decision = authorize({
      principalId: outsider.principal_id,
      principalType: outsider.principal_type,
      projectId: project.project_id,
      operation: 'record:read',
    });
    expect(decision.allowed).toBe(false);
    expect(decision.reason).toBe('no project membership');
  });
});

describe('authorization.recordAccess', () => {
  let owner, project, recordId;

  beforeEach(() => {
    resetDatabase();
    owner = registerPrincipal({
      principalType: 'owner',
      authIdentifier: 'owner2@auth.local',
      password: 'OwnerPass1234!',
    });
    project = createProject({
      name: 'Record Access Project',
      description: 'desc',
      classification: 'INTERNAL',
      ownerId: owner.principal_id,
    });
    const { createRecord } = require('../../src/knowledge/record-service.js');
    const record = createRecord({
      projectId: project.project_id,
      ownerId: owner.principal_id,
      title: 'Test Record',
      recordType: 'USER-REFERENCE',
      category: 'PROJECT-DECISION',
      content: 'content',
      classification: 'INTERNAL',
      importance: 'HIGH',
      scope: 'PROJECT',
      source: {},
      submittedBy: owner.principal_id,
      labels: [],
      tags: [],
      retentionPolicy: null,
      expiresAt: null,
      accessPolicy: { read: [owner.principal_id], write: [owner.principal_id], approve: [] },
    });
    recordId = record.recordId;
  });

  afterEach(() => {
    closeDb();
  });

  it('allows same-project record access for owner', () => {
    const decision = authorizeRecordAccess({
      principalId: owner.principal_id,
      principalType: owner.principal_type,
      projectId: project.project_id,
      operation: 'record:read',
      options: { targetRecordId: recordId },
    });
    expect(decision.allowed).toBe(true);
    expect(decision.record.record_id).toBe(recordId);
  });

  it('denies record access in wrong project', () => {
    const other = createProject({
      name: 'Other Project',
      description: 'desc',
      classification: 'INTERNAL',
      ownerId: owner.principal_id,
    });
    const decision = authorizeRecordAccess({
      principalId: owner.principal_id,
      principalType: owner.principal_type,
      projectId: other.project_id,
      operation: 'record:read',
      options: { targetRecordId: recordId },
    });
    expect(decision.allowed).toBe(false);
    expect(decision.reason).toBe('record not found or not accessible in this project');
  });

  it('denies access to nonexistent record', () => {
    const decision = authorizeRecordAccess({
      principalId: owner.principal_id,
      principalType: owner.principal_type,
      projectId: project.project_id,
      operation: 'record:read',
      options: { targetRecordId: 'rec_nonexistent' },
    });
    expect(decision.allowed).toBe(false);
    expect(decision.reason).toBe('record not found or not accessible in this project');
  });
});
