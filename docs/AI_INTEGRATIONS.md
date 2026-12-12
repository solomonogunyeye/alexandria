# Alexandria AI Platform Integrations

## Overview

Alexandria provides standardized interfaces for AI agents and platforms to securely store, retrieve, and manage knowledge. All integrations use the same central authorization and policy enforcement as the web application and REST API.

## Supported Platforms

| Platform | Authentication | Capabilities |
|----------|----------------|--------------|
| **Kilo** | API Key / Session Token | Full |
| **Claude (Anthropic)** | OAuth / Session Token | Full |
| **Gemini (Google)** | API Key / Session Token | Full |
| **Codex (OpenAI)** | Session Token | Full |
| **ChatGPT (OpenAI)** | OAuth / Session Token | Full |
| **Custom/Generic** | Email+Password / Session Token | Full |

## Core Capabilities

All platforms support:

### Knowledge Filing
- `fileKnowledge()` - Create new knowledge records with full metadata
- `updateRecord()` - Update existing records (creates new version)
- `deleteRecord()` - Soft delete with reason

### Knowledge Retrieval
- `searchKnowledge()` - Full-text, exact, or metadata search
- `retrieveRecord()` - Get specific record with content
- `getProjectContext()` - Assembled project context (identity, state, decisions, handovers, global knowledge)
- `getRecordHistory()` - Version history for a record

### Session & Handover
- `createHandover()` - Create structured handover record
- `getLatestHandover()` - Retrieve latest handover for project

### Project Management
- `listProjects()` - Accessible projects
- `getActiveProject()` - Current project context
- `switchProject()` - Change project context

### Admin (Owner only)
- `createProject()` - Create new projects
- `addMember()` - Add project members
- `createBackup()` - Create encrypted backup

## Quick Start: Custom Adapter

```javascript
const { AlexandriaClient } = require('./src/integrations/ai-platform');

async function main() {
  // Create client with email/password
  const client = await AlexandriaClient.create('custom', {
    email: 'agent@example.com',
    password: 'SecurePass1234!',
    projectId: 'proj_abc123'  // optional initial project
  });

  // File knowledge
  const receipt = await client.fileKnowledge({
    title: 'API Integration Pattern',
    recordType: 'TECHNICAL-REFERENCE',
    category: 'OPERATIONAL-PROCEDURE',
    content: 'When integrating with external APIs...',
    classification: 'INTERNAL',
    importance: 'HIGH',
    scope: 'PROJECT',
    source: { sourceType: 'AI-AGENT', originatingAgent: 'my-agent' },
    tags: ['api', 'integration', 'pattern']
  });
  console.log('Filed:', receipt.recordId);

  // Search knowledge
  const results = await client.searchKnowledge('API integration', {
    type: 'fulltext',
    limit: 10
  });
  console.log('Found:', results.results.length, 'records');

  // Get project context for startup
  const context = await client.getProjectContext();
  console.log('Project:', context.project.name);
  console.log('Decisions:', context.records.decisions.length);

  // Create handover before stopping
  await client.createHandover({
    task: 'API integration research',
    workCompleted: 'Documented REST and GraphQL patterns',
    decisionsMade: 'Use REST for simplicity',
    outstandingWork: 'Implement authentication flow',
    nextActions: 'Build auth module, write tests'
  });
}

main().catch(console.error);
```

## Platform-Specific Adapters

### Kilo Adapter

```javascript
const { AlexandriaClient } = require('./src/integrations/ai-platform');

// Using session token (recommended)
const client = await AlexandriaClient.create('kilo', {
  sessionToken: 'sess_xxx_token_xxx',
  projectId: 'proj_abc123'
});

// Or using API key
const client = await AlexandriaClient.create('kilo', {
  apiKey: 'kilo-api-key-xxx',
  projectId: 'proj_abc123'
});
```

### Claude Adapter

```javascript
const { AlexandriaClient } = require('./src/integrations/ai-platform');

// Using OAuth (requires valid Anthropic OAuth token)
const client = await AlexandriaClient.create('claude', {
  oauthToken: 'anthropic-oauth-token',
  email: 'user@example.com',
  projectId: 'proj_abc123',
  autoRegister: true  // Create principal if not exists
});

// Or using existing session
const client = await AlexandriaClient.create('claude', {
  sessionToken: 'sess_xxx_token_xxx'
});
```

### Gemini Adapter

```javascript
const { AlexandriaClient } = require('./src/integrations/ai-platform');

const client = await AlexandriaClient.create('gemini', {
  apiKey: 'gemini-api-key-xxx',
  projectId: 'proj_abc123'
});
```

### Codex Adapter

```javascript
const { AlexandriaClient } = require('./src/integrations/ai-platform');

const client = await AlexandriaClient.create('codex', {
  sessionToken: 'sess_xxx_token_xxx'
});
```

### ChatGPT Adapter

```javascript
const { AlexandriaClient } = require('./src/integrations/ai-platform');

// Using OAuth
const client = await AlexandriaClient.create('chatgpt', {
  oauthToken: 'openai-oauth-token',
  email: 'user@example.com',
  projectId: 'proj_abc123',
  autoRegister: true
});

// Or session token
const client = await AlexandriaClient.create('chatgpt', {
  sessionToken: 'sess_xxx_token_xxx'
});
```

## MCP (Model Context Protocol) Integration

Alexandria provides an MCP server for direct integration with MCP-compatible clients (Claude Desktop, etc.).

### Starting MCP Server

```bash
# Via npm script
npm run mcp

# Or directly
node scripts/mcp-server.js
```

### MCP Configuration (Claude Desktop)

Add to `claude_desktop_config.json`:

```json
{
  "mcpServers": {
    "alexandria": {
      "command": "node",
      "args": ["scripts/mcp-server.js"],
      "cwd": "/path/to/alexandria",
      "env": {
        "ALEXANDRIA_SESSION_TOKEN": "sess_xxx_token_xxx"
      }
    }
  }
}
```

### Available MCP Tools

| Tool | Description |
|------|-------------|
| `identify_principal` | Get current principal and project context |
| `identify_active_project` | Get active project details |
| `search_knowledge` | Search authorized knowledge |
| `retrieve_record` | Get record by ID with content |
| `file_knowledge` | File new knowledge record |
| `update_record` | Update existing record |
| `get_record_history` | Get version history |
| `create_handover` | Create session handover |
| `get_latest_handover` | Get latest project handover |
| `list_projects` | List accessible projects |
| `get_project_context` | Get full project context assembly |

### MCP Tool Examples

```javascript
// Search knowledge
await mcp.callTool('search_knowledge', {
  query: 'authentication patterns',
  type: 'fulltext',
  limit: 10
});

// File knowledge
await mcp.callTool('file_knowledge', {
  title: 'OAuth 2.0 Implementation',
  recordType: 'TECHNICAL-REFERENCE',
  category: 'OPERATIONAL-PROCEDURE',
  content: 'Detailed OAuth 2.0 flow...',
  classification: 'INTERNAL',
  scope: 'PROJECT'
});

// Create handover
await mcp.callTool('create_handover', {
  task: 'OAuth integration',
  workCompleted: 'Implemented authorization code flow',
  outstandingWork: 'Add PKCE support',
  nextActions: 'Implement PKCE, test with providers'
});
```

## Authentication Patterns

### Session Token (Recommended for Long-Running Agents)

```javascript
// 1. Create session via web login or CLI
// 2. Extract session token from cookie or CLI output
// 3. Use token for all subsequent operations

const client = await AlexandriaClient.create('custom', {
  sessionToken: 'sess_abc123_token_xyz'
});
```

### Email + Password (For Initial Setup)

```javascript
const client = await AlexandriaClient.create('custom', {
  email: 'agent@example.com',
  password: 'SecurePass1234!',
  projectId: 'proj_abc123'
});
// Client automatically creates session
```

### Project Context

Agents should always operate within a project context:

```javascript
// Set initial project
const client = await AlexandriaClient.create('custom', {
  email: 'agent@example.com',
  password: 'SecurePass1234!',
  projectId: 'proj_abc123'
});

// Or switch projects later
await client.switchProject('proj_xyz789');

// Current context always available
const ctx = client.getContext();
console.log(ctx.projectId);  // Current project
console.log(ctx.permissions); // Available permissions
```

## Authorization Model

All AI platform operations enforce the same authorization as the REST API:

| Operation | Required Permission | Notes |
|-----------|---------------------|-------|
| `fileKnowledge` | `record:create` | Project membership required |
| `updateRecord` | `record:update` | Own record or admin |
| `deleteRecord` | `record:delete` | Owner or admin only |
| `searchKnowledge` | `record:read` | Project-scoped |
| `retrieveRecord` | `record:read` | Project-scoped |
| `getProjectContext` | `record:read` | Project-scoped |
| `createHandover` | `record:create` | Project-scoped |
| `createProject` | `project:write` | Owner only |
| `addMember` | `project:write` | Owner/admin only |
| `createBackup` | `backup:create` | Owner/admin only |

## Security Best Practices

1. **Use Session Tokens**: Don't embed credentials in agent code
2. **Rotate Tokens**: Sessions expire automatically (8 hours default)
3. **Least Privilege**: Use appropriate principal type (agent, contributor, etc.)
4. **Project Isolation**: Agents only access their project's knowledge
5. **Audit Trail**: All operations logged with principal identity
6. **Content Classification**: Mark sensitive content as CONFIDENTIAL/RESTRICTED

## Example: Complete Agent Workflow

```javascript
const { AlexandriaClient } = require('./src/integrations/ai-platform');

class ResearchAgent {
  constructor(credentials) {
    this.client = null;
    this.credentials = credentials;
  }

  async start() {
    this.client = await AlexandriaClient.create('custom', this.credentials);
    const ctx = this.client.getContext();
    console.log(`Agent started in project: ${ctx.projectId}`);
  }

  async research(topic) {
    // Search existing knowledge
    const existing = await this.client.searchKnowledge(topic, {
      type: 'fulltext',
      limit: 20
    });

    // Get project context for background
    const context = await this.client.getProjectContext();

    // Perform research (simulated)
    const findings = await this.performResearch(topic, existing.results);

    // File new knowledge
    const receipt = await this.client.fileKnowledge({
      title: `Research: ${topic}`,
      recordType: 'RESEARCH-FINDING',
      category: 'RESEARCH-FINDING',
      content: findings,
      classification: 'INTERNAL',
      importance: 'HIGH',
      scope: 'PROJECT',
      source: { sourceType: 'AI-AGENT', originatingAgent: 'research-agent' },
      tags: ['research', topic.toLowerCase()]
    });

    return receipt.recordId;
  }

  async handover(nextTask) {
    await this.client.createHandover({
      task: nextTask,
      workCompleted: 'Research completed and filed',
      decisionsMade: 'Key findings documented',
      outstandingWork: 'Awaiting review',
      nextActions: 'Review findings, integrate into design'
    });
  }

  async performResearch(topic, existing) {
    // Implementation specific to agent
    return `Research findings for ${topic}...`;
  }
}

// Usage
const agent = new ResearchAgent({
  email: 'research-agent@example.com',
  password: 'SecurePass1234!',
  projectId: 'proj_research'
});

await agent.start();
await agent.research('Vector database comparison');
await agent.handover('Integrate findings into architecture doc');
```

## Troubleshooting

### "Invalid session token"
- Token expired (8 hours default)
- Token revoked (logout, password change)
- Solution: Re-authenticate with email/password

### "No active project context"
- Agent created without `projectId`
- Project was archived/deleted
- Solution: Call `switchProject()` with valid project ID

### "Missing record:create permission"
- Principal type lacks permission (read_only_user)
- Not a member of the project
- Solution: Add as project_contributor or higher

### "Cross-project access denied"
- Attempting to access different project
- Owner can access all; others need explicit grants
- Solution: Use sharing grants or owner credentials

### MCP Connection Issues
- Ensure Alexandria server is running
- Check session token in MCP config
- Verify MCP server starts: `npm run mcp`
- Check logs for authentication errors