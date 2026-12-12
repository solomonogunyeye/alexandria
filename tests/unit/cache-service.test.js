import { describe, it, expect, beforeEach } from 'vitest';
import { resetDatabase } from '../setup.js';
import {
  makeKey, get, set, invalidate as cacheDelete, clear,
  invalidateForProject, invalidateForPrincipal,
} from '../../src/cache/cache-service.js';
import { registerPrincipal } from '../../src/auth/principal-service.js';
import { createProject } from '../../src/project/project-service.js';

describe('cache-service', () => {
  let owner, projectA, projectB, keyA, keyB;

  beforeEach(() => {
    resetDatabase();
    clear();
    owner = registerPrincipal({
      principalType: 'owner',
      authIdentifier: 'owner@cache.local',
      password: 'OwnerPass1234!',
    });
    projectA = createProject({
      name: 'Cache Project A',
      description: 'desc',
      classification: 'INTERNAL',
      ownerId: owner.principal_id,
    });
    projectB = createProject({
      name: 'Cache Project B',
      description: 'desc',
      classification: 'INTERNAL',
      ownerId: owner.principal_id,
    });
    keyA = makeKey({ principalId: owner.principal_id, projectId: projectA.project_id, resourceId: 'foo' });
    keyB = makeKey({ principalId: owner.principal_id, projectId: projectB.project_id, resourceId: 'foo' });
  });

  it('set and get within same project', () => {
    set(keyA, 'bar', undefined, { principalId: owner.principal_id, projectId: projectA.project_id });
    const val = get(keyA);
    expect(val.hit).toBe(true);
    expect(val.value).toBe('bar');
  });

  it('cache is isolated by project', () => {
    set(keyA, 'bar');
    const valB = get(keyB);
    expect(valB.hit).toBe(false);
  });

  it('cache is isolated by principal', () => {
    const other = registerPrincipal({
      principalType: 'read_only_user',
      authIdentifier: 'other@cache.local',
      password: 'OtherPass1234!',
    });
    const keyOther = makeKey({ principalId: other.principal_id, projectId: projectA.project_id, resourceId: 'foo' });
    set(keyA, 'bar');
    const valOther = get(keyOther);
    expect(valOther.hit).toBe(false);
  });

  it('delete removes entry', () => {
    set(keyA, 'bar');
    cacheDelete(keyA);
    const val = get(keyA);
    expect(val.hit).toBe(false);
  });

  it('clear removes all entries', () => {
    set(keyA, '1');
    set(keyB, '2', undefined, { principalId: owner.principal_id, projectId: projectB.project_id });
    clear();
    expect(get(keyA).hit).toBe(false);
    expect(get(keyB).hit).toBe(false);
  });

  it('project-scoped invalidation clears only that project', () => {
    set(keyA, '1', undefined, { principalId: owner.principal_id, projectId: projectA.project_id });
    set(keyB, '2', undefined, { principalId: owner.principal_id, projectId: projectB.project_id });
    invalidateForProject(projectA.project_id);
    expect(get(keyA).hit).toBe(false);
    expect(get(keyB).hit).toBe(true);
  });
});
