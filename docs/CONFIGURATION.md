# Alexandria Configuration Guide

## Overview

Alexandria is configured through environment variables, which can be set in a `.env` file or directly in the environment. Configuration is loaded at startup by `src/config.js`.

## Configuration Reference

### Server Settings

| Variable | Default | Description |
|----------|---------|-------------|
| `ALEXANDRIA_HOST` | `127.0.0.1` | Bind address for HTTP server |
| `ALEXANDRIA_PORT` | `3000` | Port for HTTP server |
| `ALEXANDRIA_BASE_URL` | `http://localhost:3000` | Public base URL for generated links |
| `ALEXANDRIA_ENV` | `development` | Environment mode: `development`, `production`, `test` |

### Database & Storage Paths

| Variable | Default | Description |
|----------|---------|-------------|
| `ALEXANDRIA_DB_PATH` | `./data/alexandria.db` | SQLite database file path |
| `ALEXANDRIA_CONTENT_DIR` | `./data/content` | Directory for stored knowledge content |
| `ALEXANDRIA_BACKUP_DIR` | `./data/backups` | Directory for encrypted backups |
| `ALEXANDRIA_KEY_DIR` | `./data/keys` | Directory for encryption keys |

All paths are relative to the application root unless absolute.

### Security Settings

| Variable | Default | Description |
|----------|---------|-------------|
| `ALEXANDRIA_MASTER_KEY` | **REQUIRED** | 64-char hex key for encryption (32 bytes) |
| `ALEXANDRIA_COOKIE_NAME` | `alexandria_session` | Session cookie name |
| `ALEXANDRIA_COOKIE_SECURE` | `false` | Require HTTPS for cookies (set `true` in production) |
| `ALEXANDRIA_COOKIE_SAME_SITE` | `lax` | CSRF protection: `strict`, `lax`, `none` |
| `ALEXANDRIA_TOKEN_BYTES` | `32` | Session token length in bytes |
| `ALEXANDRIA_BCRYPT_COST` | `12` | Bcrypt cost factor for password hashing |

**Critical**: Generate a secure master key for production:
```bash
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
```

### Session Settings

| Variable | Default | Description |
|----------|---------|-------------|
| `ALEXANDRIA_SESSION_TTL_MS` | `28800000` (8h) | Session time-to-live |
| `ALEXANDRIA_SESSION_MAX_IDLE_MS` | `1800000` (30m) | Maximum idle time before revocation |

### Cache Settings

| Variable | Default | Description |
|----------|---------|-------------|
| `ALEXANDRIA_CACHE_ENABLED` | `true` | Enable in-memory caching |
| `ALEXANDRIA_CACHE_TTL_MS` | `300000` (5m) | Cache entry TTL |
| `ALEXANDRIA_CACHE_MAX_ENTRIES` | `10000` | Maximum cache entries |

### Logging Settings

| Variable | Default | Description |
|----------|---------|-------------|
| `ALEXANDRIA_LOG_LEVEL` | `info` | Log level: `debug`, `info`, `warn`, `error` |
| `ALEXANDRIA_LOG_DIR` | `./logs` | Log directory path |

### Search Settings

| Variable | Default | Description |
|----------|---------|-------------|
| `ALEXANDRIA_SEARCH_DEFAULT_LIMIT` | `25` | Default search result limit |
| `ALEXANDRIA_SEARCH_MAX_LIMIT` | `200` | Maximum search result limit |

## Environment-Specific Configuration

### Development

```env
NODE_ENV=development
ALEXANDRIA_HOST=127.0.0.1
ALEXANDRIA_PORT=3000
ALEXANDRIA_COOKIE_SECURE=false
ALEXANDRIA_LOG_LEVEL=debug
```

### Production

```env
NODE_ENV=production
ALEXANDRIA_HOST=0.0.0.0
ALEXANDRIA_PORT=3000
ALEXANDRIA_BASE_URL=https://alexandria.example.com
ALEXANDRIA_COOKIE_SECURE=true
ALEXANDRIA_COOKIE_SAME_SITE=strict
ALEXANDRIA_LOG_LEVEL=info
# Use a secure, randomly generated master key
ALEXANDRIA_MASTER_KEY=your-64-char-hex-key-here
```

### Testing

```env
NODE_ENV=test
ALEXANDRIA_DB_PATH=:memory:
ALEXANDRIA_LOG_LEVEL=warn
```

## Configuration Validation

The application validates configuration at startup. Required settings:

1. `ALEXANDRIA_MASTER_KEY` - Must be exactly 64 hex characters
2. All directory paths must be writable
3. Port must be available

Invalid configuration will cause startup failure with descriptive errors.

## Runtime Configuration Changes

Most settings require a server restart. The following can be changed without restart via the web interface or API:

- Cache TTL and max entries (via `/api/v1/cache/config` - admin only)
- Log level (via `/api/v1/admin/log-level` - owner only)

## Security Hardening Checklist

- [ ] Generate unique `ALEXANDRIA_MASTER_KEY` for production
- [ ] Set `ALEXANDRIA_COOKIE_SECURE=true` (requires HTTPS)
- [ ] Set `ALEXANDRIA_COOKIE_SAME_SITE=strict`
- [ ] Use strong passwords (12+ characters enforced)
- [ ] Restrict network access to trusted networks only
- [ ] Enable firewall rules for port 3000
- [ ] Regular backup schedule configured
- [ ] Log monitoring and alerting in place
- [ ] TLS termination configured (reverse proxy recommended)

## Reverse Proxy Configuration (Nginx Example)

```nginx
server {
    listen 443 ssl http2;
    server_name alexandria.example.com;

    ssl_certificate /etc/letsencrypt/live/alexandria.example.com/fullchain.pem;
    ssl_certificate_key /etc/letsencrypt/live/alexandria.example.com/privkey.pem;

    location / {
        proxy_pass http://127.0.0.1:3000;
        proxy_http_version 1.1;
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection 'upgrade';
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
        proxy_cache_bypass $http_upgrade;
        proxy_read_timeout 86400;
    }
}

server {
    listen 80;
    server_name alexandria.example.com;
    return 301 https://$server_name$request_uri;
}
```

## Troubleshooting Configuration

### Common Issues

1. **"Database not initialized"**
   - Run `npm run migrate` to create database and apply migrations

2. **"Master key must be 64 hex characters"**
   - Generate a new key: `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"`

3. **"Port already in use"**
   - Change `ALEXANDRIA_PORT` or stop conflicting process

4. **"Permission denied" on data directories**
   - Ensure the application user has write permissions to `data/`, `logs/`

5. **"better-sqlite3 compilation failed"**
   - Install build tools (see Installation Guide)
   - Run `npm rebuild better-sqlite3`

### Validation Commands

```bash
# Check configuration
node -e "require('./src/config'); console.log('Config OK')"

# Test database connection
node -e "require('./src/db').initDb(); console.log('DB OK')"

# Test encryption
node -e "require('./src/crypto'); console.log('Crypto OK')"
```

## Advanced Configuration

### Custom Migration Directory

Set `ALEXANDRIA_MIGRATIONS_DIR` to use a custom migrations location.

### Multiple Instances

For high availability, run multiple instances behind a load balancer with:
- Shared database (not recommended for SQLite - use PostgreSQL adapter)
- Shared content directory (network filesystem)
- Sticky sessions or shared session store (Redis adapter needed)

### Custom Plugins

Place custom modules in `src/plugins/` and they will be auto-loaded (experimental feature).