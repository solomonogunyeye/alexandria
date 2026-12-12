import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { resetDatabase, closeDb } from '../setup.js';

import {
  createRecord,
  getRecord,
  updateRecord,
  softDeleteRecord,
  listRecords,
} from '../../src/knowledge/record-service.js';
import { registerPrincipal } from '../../src/auth/principal-service.js';
import { createProject } from '../../src/project/project-service.js';

describe('record-service', () => {
  let owner, project;

  beforeEach(() => {
    resetDatabase();
    owner = registerPrincipal({
      principalType: 'owner',
      authIdentifier: 'owner@rs.local',
      password: 'OwnerPass1234!',
    });
    project = createProject({
      name: 'RS Project',
      description: 'desc',
      classification: 'INTERNAL',
      ownerId: owner.principal_id,
    });
  });


  it('creates a record with content hash', () => {
    const record = createRecord({
      projectId: project.project_id,
      ownerId: owner.principal_id,
      title: 'Test Record',
      recordType: 'USER-REFERENCE',
      category: 'PROJECT-DECISION',
      content: 'Hello world content here.',
      classification: 'INTERNAL',
      importance: 'HIGH',
      scope: 'PROJECT',
      source: { sourceType: 'SESSION-SUMMARY', sourceReference: 'sprint-1', originatingModel: 'codex' },
      submittedBy: owner.principal_id,
      labels: [],
      tags: [],
      retentionPolicy: null,
      expiresAt: null,
      accessPolicy: { read: [owner.principal_id], write: [owner.principal_id], approve: [] },
    });
    expect(record.record_id).toMatch(/^rec_/);
    expect(record.content_hash).toBeDefined();
    expect(record.content_size).toBeGreaterThan(0);
    expect(record.integrity_algorithm).toBe('SHA-256');
    expect(record.version).toBe(1);
  });

  it('reads back a record and verifies hash', () => {
    const record = createRecord({
      projectId: project.project_id,
      ownerId: owner.principal_id,
      title: 'Readback Test',
      recordType: 'USER-REFERENCE',
      category: 'PROJECT-DECISION',
      content: 'Content for integrity check.',
      classification: 'INTERNAL',
      importance: 'NORMAL',
      scope: 'PROJECT',
      source: {},
      submittedBy: owner.principal_id,
      labels: [],
      tags: [],
      retentionPolicy: null,
      expiresAt: null,
      accessPolicy: { read: [owner.principal_id], write: [owner.principal_id], approve: [] },
    });
    const readback = getRecord(record.record_id, project.project_id, {
      actorId: owner.principal_id,
      principalType: owner.principal_type,
      includeContent: false,
    });
    expect(readback.record_id).toBe(record.record_id);
    expect(readback.content_hash).toBe(record.content_hash);
  });

  it('returns null for nonexistent record', () => {
    const readback = getRecord('rec_nonexistent', project.project_id, {
      actorId: owner.principal_id,
      principalType: owner.principal_type,
      includeContent: false,
    });
    expect(readback).toBeNull();
  });

  it('returns null for record in wrong project', () => {
    const record = createRecord({
      projectId: project.project_id,
      ownerId: owner.principal_id,
      title: 'Cross Project',
      recordType: 'USER-REFERENCE',
      category: 'PROJECT-DECISION',
      content: 'content',
      classification: 'INTERNAL',
      importance: 'NORMAL',
      scope: 'PROJECT',
      source: {},
      submittedBy: owner.principal_id,
      labels: [],
      tags: [],
      retentionPolicy: null,
      expiresAt: null,
      accessPolicy: { read: [owner.principal_id], write: [owner.principal_id], approve: [] },
    });
    const otherProject = createProject({
      name: 'Other',
      description: 'desc',
      classification: 'INTERNAL',
      ownerId: owner.principal_id,
    });
    const readback = getRecord(record.record_id, otherProject.project_id, {
      actorId: owner.principal_id,
      principalType: owner.principal_type,
      includeContent: false,
    });
    expect(readback).toBeNull();
  });

  it('soft-delete removes record from reads', () => {
    const record = createRecord({
      projectId: project.project_id,
      ownerId: owner.principal_id,
      title: 'To Delete',
      recordType: 'USER-REFERENCE',
      category: 'PROJECT-DECISION',
      content: 'content',
      classification: 'INTERNAL',
      importance: 'NORMAL',
      scope: 'PROJECT',
      source: {},
      submittedBy: owner.principal_id,
      labels: [],
      tags: [],
      retentionPolicy: null,
      expiresAt: null,
      accessPolicy: { read: [owner.principal_id], write: [owner.principal_id], approve: [] },
    });
    const deleted = softDeleteRecord(record.record_id, project.project_id, owner.principal_id);
    expect(deleted.recordId).toBe(record.record_id);
    expect(deleted.deletedAt).toBeDefined();
    const readback = getRecord(record.record_id, project.project_id, {
      actorId: owner.principal_id,
      principalType: owner.principal_type,
      includeContent: false,
    });
    expect(readback).toBeNull();
  });

  it('lists records in a project', () => {
    createRecord({
      projectId: project.project_id,
      ownerId: owner.principal_id,
      title: 'Record One',
      recordType: 'USER-REFERENCE',
      category: 'PROJECT-DECISION',
      content: 'one',
      classification: 'INTERNAL',
      importance: 'NORMAL',
      scope: 'PROJECT',
      source: {},
      submittedBy: owner.principal_id,
      labels: [],
      tags: [],
      retentionPolicy: null,
      expiresAt: null,
      accessPolicy: { read: [owner.principal_id], write: [owner.principal_id], approve: [] },
    });
    createRecord({
      projectId: project.project_id,
      ownerId: owner.principal_id,
      title: 'Record Two',
      recordType: 'USER-REFERENCE',
      category: 'PROJECT-DECISION',
      content: 'two',
      classification: 'INTERNAL',
      importance: 'NORMAL',
      scope: 'PROJECT',
      source: {},
      submittedBy: owner.principal_id,
      labels: [],
      tags: [],
      retentionPolicy: null,
      expiresAt: null,
      accessPolicy: { read: [owner.principal_id], write: [owner.principal_id], approve: [] },
    });
    const list = listRecords(project.project_id);
    expect(list.length).toBe(2);
  });

  it('listRecords is project-scoped (does not leak across projects)', () => {
    createRecord({
      projectId: project.project_id,
      ownerId: owner.principal_id,
      title: 'Proj A Record',
      recordType: 'USER-REFERENCE',
      category: 'PROJECT-DECISION',
      content: 'a',
      classification: 'INTERNAL',
      importance: 'NORMAL',
      scope: 'PROJECT',
      source: {},
      submittedBy: owner.principal_id,
      labels: [],
      tags: [],
      retentionPolicy: null,
      expiresAt: null,
      accessPolicy: { read: [owner.principal_id], write: [owner.principal_id], approve: [] },
    });
    const otherProject = createProject({
      name: 'Proj B',
      description: 'desc',
      classification: 'INTERNAL',
      ownerId: owner.principal_id,
    });
    createRecord({
      projectId: otherProject.project_id,
      ownerId: owner.principal_id,
      title: 'Proj B Record',
      recordType: 'USER-REFERENCE',
      category: 'PROJECT-DECISION',
      content: 'b',
      classification: 'INTERNAL',
      importance: 'NORMAL',
      scope: 'PROJECT',
      source: {},
      submittedBy: owner.principal_id,
      labels: [],
      tags: [],
      retentionPolicy: null,
      expiresAt: null,
      accessPolicy: { read: [owner.principal_id], write: [owner.principal_id], approve: [] },
    });
    const listA = listRecords(project.project_id);
    expect(listA.length).toBe(1);
    expect(listA[0].title).toBe('Proj A Record');
  });
});
