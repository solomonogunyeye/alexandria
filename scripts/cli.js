#!/usr/bin/env node
'use strict';

const { initDb, closeDb, getDb, healthCheck } = require('../src/db');
const logger = require('../src/logger');
const principalService = require('../src/auth/principal-service');
const sessionService = require('../src/auth/session-service');
const projectService = require('../src/project/project-service');
const recordService = require('../src/knowledge/record-service');
const searchService = require('../src/search/search-service');
const backupService = require('../src/backup/backup-service');
const config = require('../src/config');

function nowIso() {
  return new Date().toISOString();
}

function ensureDb() {
  initDb();
}

function print(result) {
  console.log(JSON.stringify(result, null, 2));
}

function die(message, code = 1) {
  console.error(message);
  process.exit(code);
}

function requireArg(name, value) {
  if (value === undefined || value === null || value === '') {
    die(`Missing required argument: --${name}`);
  }
  return value;
}

function parseKV(argv) {
  const opts = {};
  for (let i = 2; i < argv.length; i++) {
    const arg = argv[i];
    if (!arg.startsWith('--')) continue;
    const key = arg.slice(2);
    const next = argv[i + 1];
    if (next !== undefined && !next.startsWith('--')) {
      opts[key] = next;
      i++;
    } else {
      opts[key] = true;
    }
  }
  return opts;
}

async function cmdInitDb() {
  ensureDb();
  print({ ok: true, message: 'Database initialized', path: config.paths.dbPath });
  closeDb();
}

async function cmdHealth() {
  ensureDb();
  const h = healthCheck();
  print(h);
  closeDb();
  process.exit(h.ok ? 0 : 1);
}

async function cmdRegister(opts) {
  requireArg('type', opts.type);
  requireArg('email', opts.email);
  requireArg('password', opts.password);
  ensureDb();
  const result = principalService.registerPrincipal({
    principalType: opts.type,
    authIdentifier: opts.email,
    password: opts.password,
  });
  print(result);
  closeDb();
}

async function cmdLogin(opts) {
  requireArg('email', opts.email);
  requireArg('password', opts.password);
  ensureDb();
  const auth = principalService.authenticatePrincipal(opts.email, opts.password);
  if (!auth.ok) {
    die(`Authentication failed: ${auth.reason}`, 1);
  }
  const session = sessionService.createSession({
    principalId: auth.principal.principalId,
    projectId: opts['project-id'] || undefined,
    permissions: [],
  });
  print({
    ok: true,
    sessionId: session.sessionId,
    sessionToken: session.sessionToken,
    expiresAt: session.expiresAt,
    principal: session.principal,
    project: session.project,
    permissions: session.permissions,
  });
  closeDb();
}

async function cmdCreateProject(opts) {
  requireArg('name', opts.name);
  requireArg('owner-id', opts['owner-id']);
  ensureDb();
  const project = projectService.createProject({
    name: opts.name,
    description: opts.description || null,
    ownerId: opts['owner-id'],
    classification: opts.classification || 'INTERNAL',
    retentionPolicy: opts['retention-policy'] || '90 days',
  });
  print(project);
  closeDb();
}

async function cmdListProjects(opts) {
  ensureDb();
  const db = getDb();
  const projects = db
    .prepare('SELECT * FROM projects ORDER BY created_at DESC')
    .all();
  print({ projects, count: projects.length });
  closeDb();
}

async function cmdAddMember(opts) {
  requireArg('project-id', opts['project-id']);
  requireArg('principal-id', opts['principal-id']);
  requireArg('role', opts.role);
  requireArg('added-by', opts['added-by']);
  ensureDb();
  projectService.addMember({
    projectId: opts['project-id'],
    principalId: opts['principal-id'],
    role: opts.role,
    addedBy: opts['added-by'],
  });
  print({ ok: true, message: 'Member added' });
  closeDb();
}

async function cmdFileRecord(opts) {
  requireArg('project-id', opts['project-id']);
  requireArg('title', opts.title);
  requireArg('content', opts.content);
  requireArg('owner-id', opts['owner-id']);
  ensureDb();
  const result = recordService.createRecord({
    projectId: opts['project-id'],
    title: opts.title,
    content: opts.content,
    ownerId: opts['owner-id'],
    recordType: opts['record-type'] || 'document',
    scope: opts.scope || 'PROJECT',
    classification: opts.classification || 'INTERNAL',
    accessPolicy: opts['access-policy'] ? JSON.parse(opts['access-policy']) : undefined,
  });
  print(result);
  closeDb();
}

async function cmdSearch(opts) {
  requireArg('project-id', opts['project-id']);
  ensureDb();
  const result = searchService.fullTextSearch(opts['project-id'], {
    projectId: opts['project-id'],
    query: opts.query || '',
    limit: parseInt(opts.limit || '20', 10),
    offset: parseInt(opts.offset || '0', 10),
  });
  print(result);
  closeDb();
}

async function cmdBackup(opts) {
  requireArg('actor-id', opts['actor-id']);
  ensureDb();
  const result = await backupService.createBackup({ actorId: opts['actor-id'] });
  print(result);
  closeDb();
}

async function cmdVerifyBackup(opts) {
  requireArg('backup-id', opts['backup-id']);
  ensureDb();
  const result = await backupService.verifyBackup(opts['backup-id']);
  print(result);
  closeDb();
}

async function cmdRestoreBackup(opts) {
  requireArg('backup-id', opts['backup-id']);
  requireArg('actor-id', opts['actor-id']);
  ensureDb();
  const result = await backupService.restoreBackup({
    backupId: opts['backup-id'],
    actorId: opts['actor-id'],
  });
  print(result);
  closeDb();
}

async function cmdListBackups() {
  ensureDb();
  const backups = backupService.listBackups();
  print({ backups, count: backups.length });
  closeDb();
}

async function main() {
  const argv = process.argv;
  const command = argv[2];
  const opts = parseKV(argv);

  try {
    switch (command) {
      case 'init-db':
        await cmdInitDb();
        break;
      case 'health':
        await cmdHealth();
        break;
      case 'register':
        await cmdRegister(opts);
        break;
      case 'login':
        await cmdLogin(opts);
        break;
      case 'create-project':
        await cmdCreateProject(opts);
        break;
      case 'list-projects':
        await cmdListProjects(opts);
        break;
      case 'add-member':
        await cmdAddMember(opts);
        break;
      case 'file-record':
        await cmdFileRecord(opts);
        break;
      case 'search':
        await cmdSearch(opts);
        break;
      case 'backup':
        await cmdBackup(opts);
        break;
      case 'verify-backup':
        await cmdVerifyBackup(opts);
        break;
      case 'restore-backup':
        await cmdRestoreBackup(opts);
        break;
      case 'list-backups':
        await cmdListBackups();
        break;
      default: {
        console.error(
          'Usage: node scripts/cli.js <command> [--key value ...]\n\n' +
            'Commands:\n' +
            '  init-db                          Initialize database and run migrations\n' +
            '  health                           Database health check\n' +
            '  register --type --email --password   Register a principal\n' +
            '  login --email --password [--project-id]   Authenticate and create a session\n' +
            '  create-project --name --owner-id [--description] [--classification] [--retention-policy]\n' +
            '  list-projects                    List all projects\n' +
            '  add-member --project-id --principal-id --role --added-by\n' +
            '  file-record --project-id --title --content --owner-id [--record-type] [--scope] [--classification] [--access-policy]\n' +
            '  search --project-id [--query] [--limit] [--offset]\n' +
            '  backup --actor-id                Create encrypted backup\n' +
            '  verify-backup --backup-id        Verify backup integrity\n' +
            '  restore-backup --backup-id --actor-id  Restore from backup\n' +
            '  list-backups                     List all backups\n',
        );
        process.exit(2);
      }
    }
  } catch (err) {
    logger.error('CLI command failed', { command, error: err.message, stack: err.stack });
    console.error(`Error: ${err.message}`);
    closeDb();
    process.exit(1);
  }
}

main().catch((err) => {
  logger.error('CLI failed', { error: err.message, stack: err.stack });
  console.error(`Error: ${err.message}`);
  closeDb();
  process.exit(1);
});
