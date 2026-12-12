# Alexandria Backup and Recovery Guide

## Overview

Alexandria provides encrypted, integrity-verified backups of all system data including:
- SQLite database (schema + all data)
- Knowledge content files
- Encryption keys (wrapped)
- Configuration (excluding secrets)
- Audit logs

Backups are created as encrypted tar.gz archives with AES-256-GCM encryption.

## Backup Types

### Full System Backup

Captures complete system state at a point in time. Includes:
- Database dump (SQL)
- All content files from `data/content/`
- Encryption master key (encrypted with backup passphrase)
- Metadata manifest with checksums

### Incremental Backup (Planned)

Future feature: only changes since last backup.

## Creating Backups

### Via Web Interface

1. Navigate to **Backups** in the sidebar
2. Click **"Create Backup"**
3. Enter optional description
4. Wait for completion
5. Backup appears in list with ID, timestamp, size, and record count

### Via CLI

```bash
# Create backup
npm run cli -- backup

# List backups
npm run cli -- list-backups

# Verify backup integrity
npm run cli -- verify-backup <backup-id>

# Restore from backup
npm run cli -- restore-backup <backup-id>
```

### Via REST API

```bash
# Create backup (requires authentication)
curl -X POST http://localhost:3000/api/v1/backup \
  -H "Cookie: alexandria_session=<token>"

# Verify backup
curl -X POST http://localhost:3000/api/v1/backup/verify \
  -H "Cookie: alexandria_session=<token>" \
  -H "Content-Type: application/json" \
  -d '{"backupId": "backup_abc123"}'

# List backups
curl http://localhost:3000/api/v1/backup/list \
  -H "Cookie: alexandria_session=<token>"
```

### Via MCP

```javascript
const result = await client.createBackup();
// Returns backup metadata
```

### Automated Backups

Schedule regular backups using cron (Linux/macOS) or Task Scheduler (Windows):

```bash
# Daily at 2 AM (Linux/macOS)
0 2 * * * /usr/bin/node /path/to/alexandria/scripts/cli.js backup

# Or use a wrapper script that handles authentication
```

## Backup Structure

Each backup is a `.tar.gz.enc` file containing:

```
backup_<timestamp>_<id>.tar.gz.enc
├── manifest.json          # Backup metadata and checksums
├── database.sql           # Complete database dump
├── content/               # Knowledge content files
│   └── <hash>.enc         # Encrypted content blobs
├── keys/
│   └── master.key.enc     # Wrapped master encryption key
└── config/
    └── config.json        # Non-secret configuration
```

### Manifest Format

```json
{
  "backupId": "backup_abc123",
  "createdAt": "2026-01-15T02:00:00.000Z",
  "version": "1.0",
  "alexandriaVersion": "0.1.0",
  "recordCount": 1542,
  "projectCount": 5,
  "databaseHash": "sha256:...",
  "contentHash": "sha256:...",
  "configHash": "sha256:...",
  "description": "Daily automated backup"
}
```

## Verifying Backups

### Automated Verification

Run verification after every backup:

```bash
# Via CLI (verifies latest backup)
npm run cli -- verify-backup latest

# Verify specific backup
npm run cli -- verify-backup backup_abc123
```

### Verification Checks

1. **Archive Integrity**: tar.gz decompresses without errors
2. **Encryption Integrity**: AES-GCM authentication tag validates
3. **Manifest Validation**: All declared files present
4. **Checksum Verification**: SHA-256 hashes match manifest
5. **Database Consistency**: SQLite integrity check passes
5. **Content Referential Integrity**: All referenced content files exist

### Manual Verification

```bash
# Extract and inspect (requires backup passphrase)
mkdir -p /tmp/backup_inspect
cd /tmp/backup_inspect

# Decrypt (will prompt for passphrase)
openssl enc -d -aes-256-gcm -in /path/to/backup_xxx.tar.gz.enc \
  -out backup.tar.gz -K <key> -iv <iv>

# Decompress
tar -xzf backup.tar.gz

# Inspect
cat manifest.json | jq .
sqlite3 database.sql ".schema" | head -20
```

## Restoring Backups

### Prerequisites

- **Stop Alexandria server** before restoring
- **Backup current data** before restoring (in case restore fails)
- **Same Alexandria version** recommended (migrations handle schema differences)

### Via Web Interface

1. Navigate to **Backups**
2. Click **"Verify"** on the desired backup (recommended)
3. Click **"Restore"**
4. Confirm the destructive operation
5. Wait for completion
6. Restart server

### Via CLI

```bash
# Restore latest backup
npm run cli -- restore-backup latest

# Restore specific backup
npm run cli -- restore-backup backup_abc123
```

### Via REST API

```bash
curl -X POST http://localhost:3000/api/v1/backup/restore \
  -H "Cookie: alexandria_session=<token>" \
  -H "Content-Type: application/json" \
  -d '{"backupId": "backup_abc123"}'
```

### Restore Process

1. Validates backup integrity
2. Stops accepting new requests
3. Backs up current database to `data/alexandria.db.pre-restore`
4. Restores database from SQL dump
5. Restores content files to `data/content/`
6. Restores encryption keys
7. Runs any pending migrations
8. Verifies restored data integrity
9. Updates search indexes

### Post-Restore Verification

After restore, verify:
1. Server starts successfully
2. Health check passes
3. Projects and records accessible
4. Search returns expected results
5. Audit log chain intact

## Backup Retention

### Recommended Policy

| Frequency | Retention |
|-----------|-----------|
| Daily | 30 days |
| Weekly | 12 weeks |
| Monthly | 12 months |
| Yearly | 7 years |

### Cleanup

```bash
# Manual cleanup (delete backups older than 30 days)
find data/backups -name "backup_*.tar.gz.enc" -mtime +30 -delete

# Or use the CLI (planned feature)
npm run cli -- cleanup-backups --older-than 30d
```

## Disaster Recovery Scenarios

### Scenario 1: Database Corruption

1. Stop server
2. Verify latest backup integrity
3. Restore from backup
4. Verify restored data
5. Restart server

### Scenario 2: Accidental Data Deletion

1. Identify when deletion occurred
2. Choose backup from before deletion
3. Restore from that backup
4. Re-apply any changes made after backup (if needed)

### Scenario 3: Server Migration

1. Create backup on old server
2. Copy backup file to new server
3. Install Alexandria on new server (same version)
4. Restore from backup
5. Update DNS/load balancer

### Scenario 4: Ransomware/Encryption Attack

1. Isolate affected system immediately
2. Do NOT pay ransom
3. Verify backup integrity on clean system
4. Reinstall OS and Alexandria
5. Restore from clean backup
6. Rotate all credentials and encryption keys

## Backup Encryption Details

### Algorithm

- **Cipher**: AES-256-GCM
- **Key Derivation**: PBKDF2 with 100,000 iterations
- **Salt**: 16 bytes random per backup
- **IV**: 12 bytes random per backup
- **Authentication Tag**: 16 bytes (included in encrypted file)

### Key Management

- Master key stored in `data/keys/master.key`
- Backup encrypts master key with backup-specific passphrase
- Passphrase never stored - must be provided for manual decryption
- For automated restores, Alexandria uses stored master key

### Rotating Encryption Keys

```bash
# Generate new master key
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"

# Update .env with new key
# Re-encrypt all content (requires re-filing or migration script)
# Create new backup with new key
```

## Monitoring and Alerting

### Key Metrics to Monitor

- Backup creation success/failure
- Backup size trends
- Backup duration
- Verification success rate
- Disk space in backup directory

### Alerting Rules

- Alert if backup fails 2+ times consecutively
- Alert if backup size changes >50% unexpectedly
- Alert if backup directory >80% disk usage
- Alert if verification fails

### Log Entries

Backup operations create audit log entries:
```json
{
  "operation": "backup_create",
  "authorizationDecision": "allowed",
  "details": {
    "backupId": "backup_abc123",
    "recordCount": 1542,
    "sizeBytes": 52428800,
    "durationMs": 45000
  }
}
```

## Testing Backup/Recovery

### Regular Testing Schedule

- **Monthly**: Verify latest backup integrity
- **Quarterly**: Full restore to test environment
- **Annually**: Full disaster recovery drill

### Test Procedure

1. Create test environment (separate VM/container)
2. Install same Alexandria version
3. Restore production backup
4. Verify all functionality:
   - Login and authentication
   - Project access
   - Knowledge search and retrieval
   - Record creation/update
   - Audit log integrity
   - Backup creation on restored system

## Troubleshooting

### Backup Fails with "Database Locked"

- Ensure no other process is accessing the database
- Check for long-running transactions
- Increase busy timeout: `PRAGMA busy_timeout = 10000;`

### Backup Fails with "No Space Left"

- Clean old backups
- Move backup directory to larger disk
- Compress content before backup (already done)

### Restore Fails with "Schema Mismatch"

- Ensure Alexandria version matches backup version
- Run migrations after restore: `npm run migrate`
- Check migration history in `schema_version` table

### Verification Fails with "Hash Mismatch"

- Backup file may be corrupted
- Try earlier backup
- Check disk health: `smartctl -a /dev/sdX`

## Security Considerations

- Backup files contain ALL system data including encrypted content
- Protect backup files with same rigor as production data
- Encrypt backup storage at rest (disk encryption)
- Use secure transfer for offsite backups (SFTP, HTTPS)
- Rotate backup encryption passphrases periodically
- Audit backup access logs regularly

## Offsite Backup Strategy

### 3-2-1 Rule

- **3** copies of data (production + 2 backups)
- **2** different media types (local disk + cloud/object storage)
- **1** offsite copy (different geographic location)

### Cloud Storage Options

```bash
# AWS S3
aws s3 cp data/backups/ s3://my-alexandria-backups/ --recursive --storage-class GLACIER

# Azure Blob
az storage blob upload-batch -d backups -s data/backups --account-name mystorage

# Google Cloud
gsutil -m cp -r data/backups/ gs://my-alexandria-backups/
```

### Encryption for Cloud

Backups are already encrypted, but consider additional encryption:
```bash
# Double encryption for sensitive environments
gpg --symmetric --cipher-algo AES256 backup_xxx.tar.gz.enc
```

## Recovery Time Objectives

| Scenario | RTO | RPO |
|----------|-----|-----|
| Database corruption | < 30 min | Last backup (daily) |
| Accidental deletion | < 15 min | Last backup |
| Server failure | < 1 hour | Last backup |
| Ransomware | < 4 hours | Last clean backup |
| Data center loss | < 24 hours | Offsite backup |

Configure backup frequency based on your RPO requirements.