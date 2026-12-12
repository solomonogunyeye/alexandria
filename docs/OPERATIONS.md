# Alexandria Operations Guide

## Daily Operations

### Health Monitoring

```bash
# Quick health check
curl -s http://localhost:3000/api/v1/health | jq .

# Expected response:
{
  "service": "alexandria",
  "version": "0.1.0",
  "status": "healthy",
  "database": {
    "ok": true,
    "path": "./data/alexandria.db",
    "integrity": true,
    "walMode": true,
    "foreignKeys": true,
    "journalMode": "wal"
  }
}
```

### Log Review

```bash
# View recent logs
tail -100 logs/alexandria-$(date +%Y-%m-%d).log

# Search for errors
grep -i error logs/alexandria-$(date +%Y-%m-%d).log

# Monitor in real-time
tail -f logs/alexandria-$(date +%Y-%m-%d).log
```

### Backup Verification

```bash
# Verify latest backup
npm run cli -- verify-backup latest

# Or specific backup
npm run cli -- verify-backup backup_abc123
```

### Disk Space Check

```bash
# Check data directory size
du -sh data/

# Check backup directory
du -sh data/backups/

# Check available space
df -h .
```

## Weekly Operations

### Full Backup Verification

```bash
# Verify all backups from last week
for backup in data/backups/backup_*.tar.gz.enc; do
  echo "Verifying $backup..."
  npm run cli -- verify-backup "$(basename $backup .tar.gz.enc)"
done
```

### Audit Log Integrity

```bash
# Verify audit chain
curl -s http://localhost:3000/api/v1/audit/verify | jq .

# Expected:
{
  "valid": true,
  "entriesChecked": 15420,
  "firstEntry": "2026-01-01T00:00:00.000Z",
  "lastEntry": "2026-01-15T10:30:00.000Z"
}
```

### Cleanup Old Sessions

```bash
# Sessions auto-expire, but manual cleanup if needed
sqlite3 data/alexandria.db "DELETE FROM sessions WHERE expires_at < datetime('now') OR is_active = 0;"
```

### Review User Activity

```bash
# Active principals
sqlite3 data/alexandria.db "SELECT principal_id, auth_identifier, principal_type, is_active, last_login FROM principals WHERE is_active = 1;"

# Recent logins
sqlite3 data/alexandria.db "SELECT s.principal_id, p.auth_identifier, s.created_at, s.project_id FROM sessions s JOIN principals p ON s.principal_id = p.principal_id ORDER BY s.created_at DESC LIMIT 20;"
```

## Monthly Operations

### Security Review

1. **Principal Audit**
   ```bash
   # List all principals
   sqlite3 data/alexandria.db "SELECT principal_id, auth_identifier, principal_type, is_active, created_at FROM principals;"
   ```
   - Deactivate unused accounts
   - Review principal types appropriate
   - Check for unauthorized admin accounts

2. **Project Review**
   ```bash
   # List all projects
   sqlite3 data/alexandria.db "SELECT project_id, name, status, owner_id, created_at FROM projects;"
   ```
   - Archive inactive projects
   - Verify ownership
   - Review member lists

3. **Sharing Grants Audit**
   ```bash
   # Active grants
   sqlite3 data/alexandria.db "SELECT * FROM sharing_grants WHERE revoked_at IS NULL AND (expires_at IS NULL OR expires_at > datetime('now'));"
   ```
   - Revoke expired/unused grants
   - Verify grant scopes appropriate

### Performance Review

```bash
# Database size and stats
sqlite3 data/alexandria.db "
  SELECT 
    (SELECT COUNT(*) FROM knowledge_records WHERE deleted_at IS NULL) as active_records,
    (SELECT COUNT(*) FROM knowledge_records WHERE deleted_at IS NOT NULL) as deleted_records,
    (SELECT COUNT(*) FROM projects) as projects,
    (SELECT COUNT(*) FROM principals) as principals,
    (SELECT COUNT(*) FROM sessions WHERE is_active = 1) as active_sessions;
"

# Index usage
sqlite3 data/alexandria.db "ANALYZE;"
```

### Backup Retention Cleanup

```bash
# Remove backups older than retention policy
# Keep: daily 30 days, weekly 12 weeks, monthly 12 months

# Example: Remove daily backups older than 30 days
find data/backups -name "backup_*.tar.gz.enc" -mtime +30 -delete

# Verify cleanup
ls -la data/backups/
```

## Service Management

### Start Service

```bash
# Foreground (development)
npm start

# Background (production with PM2)
pm2 start src/index.js --name alexandria

# Windows Service (NSSM)
net start Alexandria
```

### Stop Service

```bash
# Graceful shutdown
pm2 stop alexandria

# Or send SIGTERM
kill -TERM $(pgrep -f "node src/index.js")

# Windows Service
net stop Alexandria
```

### Restart Service

```bash
pm2 restart alexandria

# Or graceful restart
pm2 reload alexandria
```

### View Status

```bash
pm2 status
pm2 logs alexandria
pm2 monit
```

## Database Maintenance

### Vacuum Database

```bash
# Reclaim space after large deletions
sqlite3 data/alexandria.db "VACUUM;"

# Or with WAL checkpoint
sqlite3 data/alexandria.db "PRAGMA wal_checkpoint(TRUNCATE);"
```

### Reindex

```bash
# Rebuild indexes after bulk operations
sqlite3 data/alexandria.db "REINDEX;"
```

### Analyze Statistics

```bash
# Update query planner statistics
sqlite3 data/alexandria.db "ANALYZE;"
```

### Integrity Check

```bash
# Full integrity check
sqlite3 data/alexandria.db "PRAGMA integrity_check;"

# Quick check
sqlite3 data/alexandria.db "PRAGMA quick_check;"
```

## Log Management

### Log Rotation

Configure logrotate (Linux) or similar:

```bash
# /etc/logrotate.d/alexandria
/path/to/alexandria/logs/*.log {
    daily
    rotate 30
    compress
    delaycompress
    missingok
    notifempty
    create 640 alexandria alexandria
    sharedscripts
    postrotate
        systemctl reload alexandria > /dev/null 2>&1 || true
    endscript
}
```

### Log Levels

Adjust in `.env`:
```env
# Debug (verbose)
ALEXANDRIA_LOG_LEVEL=debug

# Info (default)
ALEXANDRIA_LOG_LEVEL=info

# Warning only
ALEXANDRIA_LOG_LEVEL=warn

# Errors only
ALEXANDRIA_LOG_LEVEL=error
```

## Monitoring and Alerting

### Key Metrics

| Metric | Warning | Critical |
|--------|---------|----------|
| Response time (p95) | > 500ms | > 2s |
| Error rate | > 1% | > 5% |
| Disk usage | > 70% | > 90% |
| Memory usage | > 70% | > 90% |
| Active sessions | > 1000 | > 5000 |
| Backup age | > 25 hours | > 48 hours |
| Audit chain valid | false | false |

### Prometheus Metrics (if enabled)

```bash
# Expose metrics endpoint (add to app.js)
app.get('/metrics', (req, res) => {
  res.set('Content-Type', 'text/plain');
  res.send(prometheusMetrics);
});
```

### Health Check Endpoint

```bash
# Liveness probe
curl -f http://localhost:3000/api/v1/health || exit 1

# Readiness probe (includes DB check)
curl -f http://localhost:3000/api/v1/health | jq -e '.status == "healthy"' || exit 1
```

## Troubleshooting Common Issues

### Server Won't Start

```bash
# Check port availability
netstat -tlnp | grep :3000

# Check database lock
ls -la data/alexandria.db*
# Remove -wal and -shm if stale
rm -f data/alexandria.db-wal data/alexandria.db-shm

# Check config
node -e "require('./src/config'); console.log('Config OK')"
```

### High Memory Usage

```bash
# Check Node.js heap
pm2 show alexandria

# Force garbage collection (if --expose-gc enabled)
kill -USR2 $(pgrep -f "node src/index.js")

# Restart if persistent
pm2 restart alexandria
```

### Slow Queries

```bash
# Enable query logging temporarily
ALEXANDRIA_LOG_LEVEL=debug npm start

# Check for missing indexes
sqlite3 data/alexandria.db "
  EXPLAIN QUERY PLAN SELECT * FROM knowledge_records WHERE project_id = 'proj_abc' AND deleted_at IS NULL;
"
```

### Database Corruption

```bash
# Stop server first!
pm2 stop alexandria

# Check integrity
sqlite3 data/alexandria.db "PRAGMA integrity_check;"

# If corrupted, restore from backup
npm run cli -- restore-backup latest

# Or recover what you can
sqlite3 data/alexandria.db ".recover" > recovered.sql
sqlite3 data/alexandria.db.new < recovered.sql
mv data/alexandria.db.new data/alexandria.db
```

## Upgrade Procedure

### Pre-Upgrade

1. Read release notes for breaking changes
2. Create full backup: `npm run cli -- backup`
3. Verify backup: `npm run cli -- verify-backup latest`
4. Notify users of maintenance window

### Upgrade Steps

```bash
# 1. Pull latest code
git pull origin main

# 2. Install dependencies
npm ci --only=production

# 3. Run migrations
npm run migrate

# 4. Run tests
npm test

# 5. Restart service
pm2 restart alexandria

# 6. Verify health
curl http://localhost:3000/api/v1/health
```

### Post-Upgrade

1. Verify all functionality
2. Check logs for errors
3. Run security tests: `npm run test:security`
4. Monitor for 30 minutes

### Rollback Procedure

```bash
# 1. Stop service
pm2 stop alexandria

# 2. Restore database from pre-upgrade backup
npm run cli -- restore-backup backup_pre_upgrade

# 3. Restore code
git checkout <previous-tag>

# 4. Install old dependencies
npm ci --only=production

# 5. Start service
pm2 start alexandria
```

## Emergency Procedures

### Complete System Recovery

1. Provision new server
2. Install same Alexandria version
3. Copy backup files
4. Restore from latest verified backup
5. Update DNS/load balancer
6. Verify all functionality

### Data Center Failover

1. Promote read replica (if using PostgreSQL)
2. Or restore from offsite backup
3. Update DNS to secondary site
4. Verify service health
4. Communicate status to users

### Security Incident

See [Security Guide](./SECURITY.md#incident-response)

## Contact and Escalation

| Severity | Response Time | Contacts |
|----------|---------------|----------|
| Critical (down) | 15 min | On-call engineer, Team lead |
| High (degraded) | 1 hour | Team lead, Dev team |
| Medium (issue) | 4 hours | Dev team |
| Low (cosmetic) | Next sprint | Dev team |

Escalation: Team lead → Engineering manager → CTO