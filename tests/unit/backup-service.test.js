import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { resetDatabase, closeDb, getDb } from '../setup.js';
import { createBackup } from '../../src/backup/backup-service.js';

describe('backup-service', () => {
  beforeEach(() => {
    resetDatabase();
  });

  afterEach(() => {
    closeDb();
  });

  it('creates an encrypted backup', async () => {
    const db = getDb();
    db.prepare(
      `INSERT INTO principals (principal_id, principal_type, auth_identifier, password_hash, password_salt, is_active, created_at, updated_at)
       VALUES (@id, @type, @ident, @hash, @salt, 1, @now, @now)`
    ).run({
      id: 'prin_backup_test',
      type: 'owner',
      ident: 'backup@test.local',
      hash: 'hash',
      salt: 'salt',
      now: new Date().toISOString(),
    });

    const result = await createBackup({ actorId: 'prin_backup_test' });
    expect(result.backupId).toBeDefined();
    expect(result.createdAt).toBeDefined();
    expect(result.archiveHash).toBeDefined();
    expect(result.recordCount).toBeGreaterThanOrEqual(0);
  });
});
