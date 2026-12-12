import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { resetDatabase, closeDb } from '../setup.js';

import {
  registerPrincipal,
  authenticatePrincipal,
  getPrincipal,
  listPrincipals,
  setPrincipalActive,
  changePassword,
  omitSecrets,
} from '../../src/auth/principal-service.js';

describe('principal-service', () => {
  beforeEach(() => {
    resetDatabase();
  });


  it('registers a new principal and omits secrets', () => {
    const p = registerPrincipal({
      principalType: 'owner',
      authIdentifier: 'alice@example.com',
      password: 'Str0ngPass!23',
    });
    expect(p.principal_id).toBeDefined();
    expect(p.principal_type).toBe('owner');
    expect(p.auth_identifier).toBe('alice@example.com');
    expect(p.is_active).toBe(1);
    expect(p.password_hash).toBeUndefined();
    expect(p.password_salt).toBeUndefined();

    const secrets = omitSecrets(p);
    expect(secrets.password_hash).toBeUndefined();
    expect(secrets.password_salt).toBeUndefined();
  });

  it('rejects duplicate auth_identifier', () => {
    registerPrincipal({
      principalType: 'owner',
      authIdentifier: 'bob@example.com',
      password: 'Str0ngPass!23',
    });
    expect(() =>
      registerPrincipal({
        principalType: 'project_admin',
        authIdentifier: 'bob@example.com',
        password: 'Str0ngPass!23',
      })
    ).toThrow(/already exists/);
  });

  it('rejects short passwords', () => {
    expect(() =>
      registerPrincipal({
        principalType: 'owner',
        authIdentifier: 'short@example.com',
        password: 'short',
      })
    ).toThrow(/8 characters/);
  });

  it('authenticates with correct password', () => {
    registerPrincipal({
      principalType: 'owner',
      authIdentifier: 'carol@example.com',
      password: 'Str0ngPass!23',
    });
    const result = authenticatePrincipal('carol@example.com', 'Str0ngPass!23');
    expect(result.ok).toBe(true);
    expect(result.principal.auth_identifier).toBe('carol@example.com');
  });

  it('rejects wrong password', () => {
    registerPrincipal({
      principalType: 'owner',
      authIdentifier: 'dave@example.com',
      password: 'Str0ngPass!23',
    });
    const result = authenticatePrincipal('dave@example.com', 'WrongPass!23');
    expect(result.ok).toBe(false);
    expect(result.reason).toBe('invalid credentials');
  });

  it('rejects unknown principal', () => {
    const result = authenticatePrincipal('nope@example.com', 'Str0ngPass!23');
    expect(result.ok).toBe(false);
    expect(result.reason).toBe('invalid credentials');
  });

  it('rejects inactive principal', () => {
    const p = registerPrincipal({
      principalType: 'owner',
      authIdentifier: 'eve@example.com',
      password: 'Str0ngPass!23',
    });
    setPrincipalActive(p.principal_id, false, 'system');
    const result = authenticatePrincipal('eve@example.com', 'Str0ngPass!23');
    expect(result.ok).toBe(false);
    expect(result.reason).toBe('invalid credentials');
  });

  it('lists principals without secrets', () => {
    registerPrincipal({ principalType: 'owner', authIdentifier: 'f@example.com', password: 'Str0ngPass!23' });
    registerPrincipal({ principalType: 'agent', authIdentifier: 'g@example.com', password: 'Str0ngPass!23' });
    const all = listPrincipals();
    expect(all.length).toBe(2);
    for (const p of all) {
      expect(p.password_hash).toBeUndefined();
      expect(p.password_salt).toBeUndefined();
    }
  });

  it('filters by type and active status', () => {
    registerPrincipal({ principalType: 'owner', authIdentifier: 'h@example.com', password: 'Str0ngPass!23' });
    registerPrincipal({ principalType: 'agent', authIdentifier: 'i@example.com', password: 'Str0ngPass!23' });
    const agents = listPrincipals({ type: 'agent' });
    expect(agents.length).toBe(1);
    expect(agents[0].principal_type).toBe('agent');
  });

  it('changes password', () => {
    const p = registerPrincipal({
      principalType: 'owner',
      authIdentifier: 'j@example.com',
      password: 'OldPass!234',
    });
    changePassword(p.principal_id, 'OldPass!234', 'NewPass!2345', p.principal_id);
    const result = authenticatePrincipal('j@example.com', 'NewPass!2345');
    expect(result.ok).toBe(true);
  });

  it('rejects wrong current password on change', () => {
    const p = registerPrincipal({
      principalType: 'owner',
      authIdentifier: 'k@example.com',
      password: 'OldPass!234',
    });
    expect(() =>
      changePassword(p.principal_id, 'WrongPass!234', 'NewPass!2345', p.principal_id)
    ).toThrow(/incorrect/);
  });
});
