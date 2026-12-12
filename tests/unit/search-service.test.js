import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { resetDatabase, closeDb } from '../setup.js';

import { fullTextSearch, exactSearch } from '../../src/search/search-service.js';
import { registerPrincipal } from '../../src/auth/principal-service.js';
import { createProject } from '../../src/project/project-service.js';
import { createRecord } from '../../src/knowledge/record-service.js';

describe('search-service', () => {
  let owner, projectA, projectB;

  beforeEach(() => {
    resetDatabase();
    owner = registerPrincipal({
      principalType: 'owner',
      authIdentifier: 'owner@search.local',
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

    createRecord({
      projectId: projectA.project_id,
      ownerId: owner.principal_id,
      title: 'Alpha Record',
      recordType: 'USER-REFERENCE',
      category: 'PROJECT-DECISION',
      content: 'This is about quantum computing algorithms.',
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
    createRecord({
      projectId: projectB.project_id,
      ownerId: owner.principal_id,
      title: 'Beta Record',
      recordType: 'USER-REFERENCE',
      category: 'PROJECT-DECISION',
      content: 'This is about machine learning models.',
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
  });


  it('full-text search finds records by content', () => {
    const results = fullTextSearch(projectA.project_id, {
      query: 'quantum computing',
      actorId: owner.principal_id,
      principalType: owner.principal_type,
    });
    expect(results.total).toBeGreaterThanOrEqual(1);
    expect(results.results.some((r) => r.title === 'Alpha Record')).toBe(true);
  });

  it('search is project-scoped (no cross-project leakage)', () => {
    const resultsA = fullTextSearch(projectA.project_id, {
      query: 'quantum',
      actorId: owner.principal_id,
      principalType: owner.principal_type,
    });
    const resultsB = fullTextSearch(projectB.project_id, {
      query: 'machine learning',
      actorId: owner.principal_id,
      principalType: owner.principal_type,
    });
    expect(resultsA.total).toBeGreaterThanOrEqual(1);
    expect(resultsB.total).toBeGreaterThanOrEqual(1);
    // Project A search should not return Project B records
    expect(resultsA.results.some((r) => r.title === 'Beta Record')).toBe(false);
    // Project B search should not return Project A records
    expect(resultsB.results.some((r) => r.title === 'Alpha Record')).toBe(false);
  });

  it('exact search finds records by title', () => {
    const results = exactSearch(projectA.project_id, {
      query: 'Alpha Record',
      actorId: owner.principal_id,
      principalType: owner.principal_type,
    });
    expect(results.total).toBeGreaterThanOrEqual(1);
  });

  it('returns empty for no matches', () => {
    const results = fullTextSearch(projectA.project_id, {
      query: 'nonexistent term xyzzy',
      actorId: owner.principal_id,
      principalType: owner.principal_type,
    });
    expect(results.total).toBe(0);
    expect(results.results.length).toBe(0);
  });
});
