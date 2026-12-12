# Alexandria Installation Guide

## System Requirements

- **Operating System**: Windows 10/11, Linux (Ubuntu 20.04+), macOS 12+
- **Node.js**: Version 20.x or higher (LTS recommended)
- **npm**: Version 10.x or higher (comes with Node.js)
- **Disk Space**: Minimum 500 MB for application + data
- **Memory**: Minimum 512 MB RAM available

## Quick Start

### 1. Clone Repository

```bash
git clone https://github.com/solomonogunyeye/alexandria.git
cd alexandria
```

### 2. Install Dependencies

```bash
npm install
```

This installs all production dependencies including:
- `better-sqlite3` (native SQLite bindings)
- `express` (HTTP server)
- `@modelcontextprotocol/sdk` (MCP integration)
- `zod` (schema validation)

### 3. Initialize Database

```bash
npm run migrate
```

This creates the SQLite database at `data/alexandria.db` and applies all migrations.

### 4. Configure Environment

Copy the example environment file and adjust as needed:

```bash
cp .env.example .env
```

Key configuration options in `.env`:

```env
# Server
ALEXANDRIA_HOST=127.0.0.1
ALEXANDRIA_PORT=3000
ALEXANDRIA_BASE_URL=http://localhost:3000

# Database
ALEXANDRIA_DB_PATH=./data/alexandria.db
ALEXANDRIA_CONTENT_DIR=./data/content
ALEXANDRIA_BACKUP_DIR=./data/backups
ALEXANDRIA_KEY_DIR=./data/keys

# Security (CHANGE THESE IN PRODUCTION!)
ALEXANDRIA_MASTER_KEY=0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef
ALEXANDRIA_COOKIE_NAME=alexandria_session
ALEXANDRIA_COOKIE_SECURE=false
ALEXANDRIA_COOKIE_SAME_SITE=lax

# Session
ALEXANDRIA_SESSION_TTL_MS=28800000  # 8 hours
ALEXANDRIA_SESSION_MAX_IDLE_MS=1800000  # 30 minutes

# Cache
ALEXANDRIA_CACHE_ENABLED=true
ALEXANDRIA_CACHE_TTL_MS=300000  # 5 minutes
ALEXANDRIA_CACHE_MAX_ENTRIES=10000

# Logging
ALEXANDRIA_LOG_LEVEL=info
ALEXANDRIA_LOG_DIR=./logs

# Environment
NODE_ENV=development
```

### 5. Start Server

```bash
npm start
```

The server will be available at `http://localhost:3000` (or your configured host/port).

### 6. Access Web Interface

Open your browser and navigate to `http://localhost:3000` to access the Alexandria web interface.

## First-Time Setup

### Create Initial Administrator

1. Navigate to the web interface
2. Click "Register" tab
3. Select "Owner (System Admin)" as principal type
4. Enter your email and a strong password (minimum 12 characters)
5. Click "Register"

### Create First Project

1. Login with your new administrator account
2. Click the "+" button next to the project selector
3. Enter project name and description
4. Click "Create Project"
5. Select the project from the dropdown to make it active

## Directory Structure

After installation, the following directory structure is created:

```
alexandria/
├── src/                 # Application source code
│   ├── api/            # REST API routes and middleware
│   ├── auth/           # Authentication and authorization
│   ├── knowledge/      # Knowledge management (filing, records)
│   ├── search/         # Search functionality
│   ├── backup/         # Backup and recovery
│   ├── project/        # Project management
│   ├── mcp/            # MCP server implementation
│   ├── integrations/   # AI platform integrations
│   └── ...
├── public/             # Frontend assets
│   ├── index.html      # Main HTML file
│   ├── css/            # Stylesheets
│   └── js/             # Frontend JavaScript
├── database/
│   └── migrations/     # SQL migration files
├── scripts/            # Utility scripts
│   ├── cli.js          # Command-line interface
│   ├── migrate.js      # Database migration runner
│   └── mcp-server.js   # MCP server entry point
├── tests/              # Test suite
├── data/               # Runtime data (created automatically)
│   ├── alexandria.db   # SQLite database
│   ├── content/        # Stored knowledge content
│   ├── backups/        # Encrypted backups
│   └── keys/           # Encryption keys
├── logs/               # Application logs
├── docs/               # Documentation
├── package.json
└── .env                # Environment configuration
```

## Windows-Specific Notes

### Native Module Compilation

The `better-sqlite3` package requires native compilation. On Windows:

1. Ensure **Visual Studio Build Tools** are installed:
   - Download from: https://visualstudio.microsoft.com/downloads/#build-tools-for-visual-studio-2022
   - Select "C++ build tools" workload

2. Or use **Windows Build Tools** via npm:
   ```bash
   npm install --global windows-build-tools
   ```

3. If compilation fails, try:
   ```bash
   npm rebuild better-sqlite3
   ```

### Path Length Limitations

Windows has a 260-character path limit by default. If you encounter issues:

1. Enable long paths in Windows 10/11:
   - Group Policy: `Computer Configuration > Administrative Templates > System > Filesystem > Enable Win32 long paths`
   - Or registry: `HKEY_LOCAL_MACHINE\SYSTEM\CurrentControlSet\Control\FileSystem\LongPathsEnabled = 1`

2. Or clone to a short path like `C:\alexandria`

### Running as a Service

For production deployments, consider running Alexandria as a Windows Service using:

- **NSSM** (Non-Sucking Service Manager): https://nssm.cc/
- **PM2** with `pm2-service`: `npm install -g pm2 pm2-service`

Example with NSSM:
```bash
nssm install Alexandria "C:\Program Files\nodejs\node.exe" "C:\path\to\alexandria\src\index.js"
nssm set Alexandria AppDirectory "C:\path\to\alexandria"
nssm set Alexandria AppEnvironmentExtra "NODE_ENV=production"
nssm start Alexandria
```

## Docker Deployment (Optional)

```dockerfile
FROM node:20-alpine

WORKDIR /app

COPY package*.json ./
RUN npm ci --only=production

COPY . .

RUN mkdir -p data/content data/backups data/keys logs

EXPOSE 3000

CMD ["npm", "start"]
```

Build and run:
```bash
docker build -t alexandria .
docker run -d -p 3000:3000 -v $(pwd)/data:/app/data -v $(pwd)/logs:/app/logs --env-file .env alexandria
```

## Verification

After installation, verify the system is working:

1. **Health Check**: `curl http://localhost:3000/api/v1/health`
   ```json
   {
     "service": "alexandria",
     "version": "0.1.0",
     "status": "healthy",
     "database": { "ok": true, "path": "./data/alexandria.db" }
   }
   ```

2. **OpenAPI Spec**: `curl http://localhost:3000/api/v1/openapi.json`

3. **Web Interface**: Navigate to `http://localhost:3000`

4. **CLI**: `npm run cli -- --help`

## Next Steps

- Read the [Configuration Guide](./CONFIGURATION.md)
- Review [Security Considerations](./SECURITY.md)
- Set up [Backup Procedures](./BACKUP_RECOVERY.md)
- Configure [AI Platform Integrations](./AI_INTEGRATIONS.md)