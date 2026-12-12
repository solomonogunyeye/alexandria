'use strict';

const crypto = require('node:crypto');
const { hashPassword, verifyPassword } = require('../crypto');
const { initDb, getDb } = require('../db');
const { log } = require('../audit/audit-logger');
const logger = require('../logger');

function nowIso() {
  return new Date().toISOString();
}

const PRINCIPAL_TYPES = new Set([
  'owner',
  'project_admin',
  'project_contributor',
  'read_only_user',
  'agent',
  'system',
]);

function generatePrincipalId(prefix = 'prin') {
  return `${prefix}_${crypto.randomUUID()}`;
}

function validatePrincipalType(type) {
  if (!PRINCIPAL_TYPES.has(type)) {
    throw new Error(`Invalid principal type: ${type}`);
  }
}

function registerPrincipal({ principalType, authIdentifier, password }) {
  validatePrincipalType(principalType);
  const db = getDb();

  const existing = db
    .prepare('SELECT principal_id FROM principals WHERE auth_identifier = ?')
    .get(authIdentifier);
  if (existing) {
    throw new Error(`Principal already exists: ${authIdentifier}`);
  }

  const principalId = generatePrincipalId();
  let passwordHash = null;
  let passwordSalt = null;
  const now = nowIso();
  if (password !== undefined && password !== null) {
    if (typeof password !== 'string' || password.length < 8) {
      throw new Error('Password must be at least 8 characters');
    }
    ({ hash: passwordHash, salt: passwordSalt } = hashPassword(password));
  }

  const insert = db.prepare(
    `INSERT INTO principals
       (principal_id, principal_type, auth_identifier, password_hash, password_salt, is_active, created_at, updated_at)
     VALUES (@principalId, @principalType, @authIdentifier, @passwordHash, @passwordSalt, 1, @now, @now)`
  );
  const tx = db.transaction(() => {
    insert.run({
      principalId,
      principalType,
      authIdentifier,
      passwordHash,
      passwordSalt,
      now,
    });
  });
  tx();

  log({
    actorId: 'system',
    principalType: 'system',
    projectId: null,
    operation: 'principal_register',
    authorizationDecision: 'allowed',
    details: { principalId, principalType, authIdentifier },
  });
  logger.info('Principal registered', { principalId, principalType, authIdentifier });

  return omitSecrets(getPrincipal(principalId));
}

function authenticatePrincipal(authIdentifier, password) {
  const db = getDb();
  const principal = db
    .prepare(
      'SELECT * FROM principals WHERE auth_identifier = ? AND is_active = 1'
    )
    .get(authIdentifier);

  if (!principal) {
    log({
      actorId: authIdentifier,
      principalType: 'unknown',
      projectId: null,
      operation: 'authenticate',
      authorizationDecision: 'denied',
      reason: 'principal not found or inactive',
    });
    logger.warn('Authentication failed: principal not found or inactive', {
      authIdentifier,
    });
    return { ok: false, reason: 'invalid credentials' };
  }

  if (!principal.password_hash || !principal.password_salt) {
    log({
      actorId: principal.principal_id,
      principalType: principal.principal_type,
      projectId: null,
      operation: 'authenticate',
      authorizationDecision: 'denied',
      reason: 'passwordless principal cannot authenticate with password',
    });
    return { ok: false, reason: 'invalid credentials' };
  }

  const valid = verifyPassword(password, principal.password_hash, principal.password_salt);
  if (!valid) {
    log({
      actorId: principal.principal_id,
      principalType: principal.principal_type,
      projectId: null,
      operation: 'authenticate',
      authorizationDecision: 'denied',
      reason: 'invalid password',
    });
    logger.warn('Authentication failed: invalid password', {
      principalId: principal.principal_id,
    });
    return { ok: false, reason: 'invalid credentials' };
  }

  log({
    actorId: principal.principal_id,
    principalType: principal.principal_type,
    projectId: null,
    operation: 'authenticate',
    authorizationDecision: 'allowed',
  });
  logger.info('Principal authenticated', { principalId: principal.principal_id });

  return { ok: true, principal: omitSecrets(principal) };
}

function getPrincipal(principalId) {
  const db = getDb();
  return db.prepare('SELECT * FROM principals WHERE principal_id = ?').get(principalId);
}

function getPrincipalByIdentifier(authIdentifier) {
  const db = getDb();
  return db.prepare('SELECT * FROM principals WHERE auth_identifier = ?').get(authIdentifier);
}

function listPrincipals({ type, activeOnly = true } = {}) {
  const db = getDb();
  let sql = 'SELECT * FROM principals';
  const params = [];
  const clauses = [];
  if (type) {
    clauses.push('principal_type = ?');
    params.push(type);
  }
  if (activeOnly) {
    clauses.push('is_active = 1');
  }
  if (clauses.length) sql += ' WHERE ' + clauses.join(' AND ');
  sql += ' ORDER BY created_at DESC';
  return db.prepare(sql).all(params).map(omitSecrets);
}

function setPrincipalActive(principalId, isActive, actorId) {
  const db = getDb();
  const now = nowIso();
  const result = db
    .prepare(
      'UPDATE principals SET is_active = @active, updated_at = @now WHERE principal_id = @id'
    )
    .run({ active: isActive ? 1 : 0, now, id: principalId });
  if (result.changes === 0) throw new Error('Principal not found');
  log({
    actorId,
    principalType: 'system',
    projectId: null,
    operation: isActive ? 'principal_activate' : 'principal_deactivate',
    authorizationDecision: 'allowed',
    details: { principalId },
  });
  return getPrincipal(principalId);
}

function changePassword(principalId, currentPassword, newPassword, actorId) {
  const db = getDb();
  const principal = db.prepare('SELECT * FROM principals WHERE principal_id = ?').get(principalId);
  if (!principal) throw new Error('Principal not found');
  if (!verifyPassword(currentPassword, principal.password_hash, principal.password_salt)) {
    throw new Error('Current password is incorrect');
  }
  if (typeof newPassword !== 'string' || newPassword.length < 8) {
    throw new Error('New password must be at least 8 characters');
  }
  const { hash: passwordHash, salt: passwordSalt } = hashPassword(newPassword);
  const now = nowIso();
  db.prepare(
    'UPDATE principals SET password_hash = @hash, password_salt = @salt, updated_at = @now WHERE principal_id = @id'
  ).run({ hash: passwordHash, salt: passwordSalt, now, id: principalId });
  log({
    actorId: actorId || principalId,
    principalType: principal.principal_type,
    projectId: null,
    operation: 'password_change',
    authorizationDecision: 'allowed',
    details: { principalId },
  });
}

function omitSecrets(principal) {
  if (!principal) return undefined;
  const { password_hash, password_salt, ...rest } = principal;
  // CamelCase aliases for callers that expect camelCase properties.
  rest.principalId = rest.principal_id;
  rest.principalType = rest.principal_type;
  rest.authIdentifier = rest.auth_identifier;
  rest.passwordHash = rest.password_hash;
  rest.passwordSalt = rest.password_salt;
  rest.createdAt = rest.created_at;
  rest.updatedAt = rest.updated_at;
  return rest;
}

module.exports = {
  generatePrincipalId,
  registerPrincipal,
  authenticatePrincipal,
  getPrincipal,
  getPrincipalByIdentifier,
  listPrincipals,
  setPrincipalActive,
  changePassword,
  omitSecrets,
  PRINCIPAL_TYPES,
};
