# Alexandria Troubleshooting Guide

## Quick Diagnostic Commands

```bash
# System health
curl -s http://localhost:3000/api/v1/health | jq .

# Configuration check
node -e "require('./src/config'); console.log('Config: OK')"

# Database check
node -e "require('./src/db').initDb(); console.log('DB: OK')"

# Test suite
npm test

# Security tests
npm run test:security
```

## Installation Issues

### "better-sqlite3 compilation failed"

**Symptoms**: `npm install` fails with gyp errors

**Causes**: Missing build tools, Python version issues, Node.js version mismatch

**Solutions**:

1. **Windows**: Install Visual Studio Build Tools
   ```bash
   # Download from https://visualstudio.microsoft.com/downloads/
   # Select "Desktop development with C++"
   ```

2. **Use Node.js LTS**: Ensure Node.js 20.x or 22.x
   ```bash
   node --version  # Should be v20.x.x or v22.x.x
   ```

3. **Rebuild native modules**:
   ```bash
   npm rebuild better-sqlite3
   ```

4. **Clear npm cache**:
   ```bash
   npm cache clean --force
   rm -rf node_modules package-lock.json
   npm install
   ```

### "EACCES permission denied"

**Symptoms**: Permission errors during install or runtime

**Solutions**:

1. **Fix npm permissions** (don't use sudo):
   ```bash
   mkdir ~/.npm-global
   npm config set prefix '~/.npm-global'
   echo 'export PATH=~/.npm-global/bin:$PATH' >> ~/.profile
   source ~/.profile
   ```

2. **Fix project directory permissions**:
   ```bash
   chown -R $USER:$USER /path/to/alexandria
   chmod -R u+rwX /path/to/alexandria
   ```

### "Port already in use"

**Symptoms**: `Error: listen EADDRINUSE: address already in use :::3000`

**Solutions**:

1. **Find and kill process**:
   ```bash
   # Linux/macOS
   lsof -i :3000
   kill -9 <PID>

   # Windows
   netstat -ano | findstr :3000
   taskkill /PID <PID> /F
   ```

2. **Change port in .env**:
   ```env
   ALEXANDRIA_PORT=3001
   ```

## Runtime Issues

### "Database not initialized"

**Symptoms**: `Error: Database not initialized. Call initDb() first.`

**Solutions**:

1. **Run migrations**:
   ```bash
   npm run migrate
   ```

2. **Check database path**:
   ```bash
   ls -la data/alexandria.db
   # Should exist and be writable
   ```

3. **Verify config**:
   ```bash
   node -e "console.log(require('./src/config').paths.dbPath)"
   ```

### "Master key must be 64 hex characters"

**Symptoms**: Startup fails with master key error

**Solutions**:

1. **Generate valid key**:
   ```bash
   node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
   ```

2. **Update .env**:
   ```env
   ALEXANDRIA_MASTER_KEY=your-64-char-hex-key-here
   ```

3. **Verify key format**:
   ```bash
   node -e "const k=require('./src/config').masterKey; console.log(k.length===64 && /^[0-9a-f]+$/.test(k) ? 'OK' : 'INVALID')"
   ```

### "Session token not found"

**Symptoms**: Authentication works but subsequent requests fail

**Solutions**:

1. **Check cookie settings**:
   - `ALEXANDRIA_COOKIE_SECURE=false` for HTTP
   - `ALEXANDRIA_COOKIE_SAME_SITE=lax` for cross-site

2. **Verify cookie domain**:
   - No domain set for localhost
   - Set domain for production subdomains

3. **Check session TTL**:
   ```env
   ALEXANDRIA_SESSION_TTL_MS=28800000  # 8 hours
   ```

### "No active project context"

**Symptoms**: API returns 400 "No project context"

**Solutions**:

1. **Login with project**:
   ```bash
   curl -X POST http://localhost:3000/api/v1/auth/login \
     -H "Content-Type: application/json" \
     -d '{"authIdentifier":"user@example.com","password":"pass","projectId":"proj_abc123"}'
   ```

2. **Select project in web UI** via dropdown

3. **Create project if none exist**

### "Cross-project access denied"

**Symptoms**: 403 when accessing records

**Solutions**:

1. **Verify project membership**:
   ```bash
   # Check membership
   sqlite3 data/alexandria.db "
     SELECT * FROM project_members 
     WHERE project_id='proj_xyz' AND principal_id='prin_abc' AND revoked_at IS NULL;
   "
   ```

2. **Check principal type permissions**

3. **Use sharing grants for cross-project access**

### "Invalid session token"

**Symptoms**: 401 on authenticated requests

**Solutions**:

1. **Token expired** - Re-login
2. **Password changed** - All sessions revoked
3. **Principal deactivated** - Contact admin
4. **Clock skew** - Sync server time

## Performance Issues

### Slow Search Queries

**Symptoms**: Search takes > 1 second

**Solutions**:

1. **Check indexes**:
   ```bash
   sqlite3 data/alexandria.db "
     EXPLAIN QUERY PLAN 
     SELECT * FROM knowledge_records 
     WHERE project_id = 'proj_abc' AND deleted_at IS NULL 
     AND content MATCH 'search term';
   "
   ```

2. **Rebuild FTS index**:
   ```bash
   sqlite3 data/alexandria.db "
     INSERT INTO search_index(search_index) VALUES('rebuild');
   "
   ```

3. **Limit results**:
   ```bash
   # Use smaller limits
   ?limit=10
   ```

### High Memory Usage

**Symptoms**: Node.js process > 1GB RAM

**Solutions**:

1. **Restart service**:
   ```bash
   pm2 restart alexandria
   ```

2. **Reduce cache size**:
   ```env
   ALEXANDRIA_CACHE_MAX_ENTRIES=5000
   ```

3. **Enable GC** (Node.js flag):
   ```bash
   node --expose-gc src/index.js
   ```

### Slow Startup

**Symptoms**: Server takes > 10 seconds to start

**Solutions**:

1. **Check database size**:
   ```bash
   ls -lh data/alexandria.db
   ```

2. **Run vacuum**:
   ```bash
   sqlite3 data/alexandria.db "VACUUM;"
   ```

3. **Disable debug logging**:
   ```env
   ALEXANDRIA_LOG_LEVEL=info
   ```

## Data Issues

### Missing Records After Restore

**Symptoms**: Records not visible after backup restore

**Solutions**:

1. **Verify backup included records**:
   ```bash
   # Check backup manifest
   npm run cli -- verify-backup backup_xxx
   ```

2. **Check project context**:
   - Records are project-scoped
   - Ensure correct project selected

3. **Run migrations**:
   ```bash
   npm run migrate
   ```

### Duplicate Records

**Symptoms**: Filing creates duplicates

**Solutions**:

1. **Use idempotency keys**:
   ```javascript
   await client.fileKnowledge({
     title: 'Record',
     content: 'Content',
     idempotencyKey: 'unique-key-per-record'
   });
   ```

2. **Check deduplication logic** in filing service

### Corrupted Content Files

**Symptoms**: Record content fails to load

**Solutions**:

1. **Verify content hash**:
   ```bash
   # Check record
   sqlite3 data/alexandria.db "
     SELECT record_id, content_hash, content_size 
     FROM knowledge_records WHERE record_id = 'rec_xxx';
   "
   ```

2. **Check content file**:
   ```bash
   ls -la data/content/<hash>.enc
   ```

3. **Restore from backup** if file missing

## Backup/Restore Issues

### Backup Fails

**Symptoms**: `npm run cli -- backup` fails

**Solutions**:

1. **Check disk space**:
   ```bash
   df -h data/
   ```

2. **Check permissions**:
   ```bash
   ls -ld data/backups/
   # Should be writable by app user
   ```

3. **Check for locked database**:
   ```bash
   # Ensure no other process using DB
   lsof data/alexandria.db
   ```

### Restore Fails

**Symptoms**: Restore command fails

**Solutions**:

1. **Stop server first**:
   ```bash
   pm2 stop alexandria
   npm run cli -- restore-backup backup_xxx
   pm2 start alexandria
   ```

2. **Verify backup integrity first**:
   ```bash
   npm run cli -- verify-backup backup_xxx
   ```

3. **Check version compatibility**:
   - Backup and restore versions should match
   - Run migrations after restore

### Verification Fails

**Symptoms**: Backup verification returns invalid

**Solutions**:

1. **Check backup file integrity**:
   ```bash
   # Test decrypt
   openssl enc -d -aes-256-gcm -in data/backups/backup_xxx.tar.gz.enc -out /dev/null
   ```

2. **Verify manifest checksums**

3. **Try different backup**

## MCP Integration Issues

### "MCP server not starting"

**Symptoms**: `npm run mcp` fails

**Solutions**:

1. **Check session token**:
   ```bash
   export ALEXANDRIA_SESSION_TOKEN=sess_xxx_token_xxx
   npm run mcp
   ```

2. **Verify Alexandria server running**:
   ```bash
   curl http://localhost:3000/api/v1/health
   ```

3. **Check stdio communication**

### "Authentication failed in MCP"

**Solutions**:

1. **Use valid session token**
2. **Token must have project context**
3. **Principal must be active**

## CLI Issues

### "Command not found"

**Solutions**:

1. **Use npm run**:
   ```bash
   npm run cli -- backup
   # Not: cli backup
   ```

2. **Install globally** (optional):
   ```bash
   npm link
   # Then: alexandria-cli backup
   ```

### "Unknown command"

**Solutions**:

1. **Check available commands**:
   ```bash
   npm run cli -- --help
   ```

2. **Commands**: `init-db`, `health`, `register`, `login`, `create-project`, `list-projects`, `add-member`, `file-record`, `search`, `backup`, `verify-backup`, `restore-backup`, `list-backups`

## Web UI Issues

### Page Not Loading

**Solutions**:

1. **Check server running**:
   ```bash
   curl http://localhost:3000/
   ```

2. **Check static files**:
   ```bash
   ls -la public/
   ```

3. **Clear browser cache**

### Login Fails Silently

**Solutions**:

1. **Check network tab** for failed requests
2. **Verify CSRF/cookie settings**
3. **Check console for JS errors**

### Search Returns No Results

**Solutions**:

1. **Verify project selected** in dropdown
2. **Check record exists** in project
3. **Try different search type** (exact, fulltext, metadata)

## Database Issues

### "Database is locked"

**Solutions**:

1. **Stop all processes**:
   ```bash
   pm2 stop all
   ```

2. **Remove stale locks**:
   ```bash
   rm -f data/alexandria.db-wal data/alexandria.db-shm
   ```

3. **Check for long transactions**

### "Disk I/O error"

**Solutions**:

1. **Check disk health**:
   ```bash
   smartctl -a /dev/sdX
   ```

2. **Check disk space**:
   ```bash
   df -h
   ```

3. **Run integrity check**:
   ```bash
   sqlite3 data/alexandria.db "PRAGMA integrity_check;"
   ```

### Migration Fails

**Solutions**:

1. **Check migration status**:
   ```bash
   sqlite3 data/alexandria.db "SELECT * FROM schema_version;"
   ```

2. **Manual migration** if needed

3. **Restore from backup** and retry

## Network Issues

### Cannot Connect from Remote

**Solutions**:

1. **Bind to 0.0.0.0**:
   ```env
   ALEXANDRIA_HOST=0.0.0.0
   ```

2. **Check firewall**:
   ```bash
   # Linux
   ufw allow 3000
   # Windows
   netsh advfirewall firewall add rule name="Alexandria" dir=in action=allow protocol=TCP localport=3000
   ```

3. **Use reverse proxy** (recommended)

### TLS/SSL Issues

**Solutions**:

1. **Valid certificates** for domain
2. **Certificate chain** complete
3. **HSTS headers** configured
4. **Cookie secure flag** set

## Getting Help

### Logs to Collect

```bash
# Application logs
tar -czf alexandria-logs-$(date +%Y%m%d).tar.gz logs/

# Configuration (redact secrets)
cat .env | sed 's/=.*/=***/' > config-redacted.txt

# Database schema (no data)
sqlite3 data/alexandria.db ".schema" > schema.sql

# System info
node --version > version.txt
npm --version >> version.txt
uname -a >> version.txt
```

### Support Channels

- **Documentation**: Check all `.md` files in `docs/`
- **Tests**: Run `npm test` to verify baseline
- **Security Issues**: security@alexandria.example.com
- **General Issues**: Check test suite for expected behavior

### Before Reporting

1. Run `npm test` - all 88 tests should pass
2. Run `npm run test:security` - 30 security tests should pass
3. Check `npm run cli -- health` returns healthy
3. Verify backup/restore works
4. Note exact error messages and steps to reproduce