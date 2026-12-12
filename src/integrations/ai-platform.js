'use strict';

const crypto = require('node:crypto');
const { initDb, getDb } = require('../db');
const sessionService = require('../auth/session-service');
const principalService = require('../auth/principal-service');
const projectService = require('../project/project-service');
const recordService = require('../knowledge/record-service');
const filing = require('../knowledge/filing');
const searchService = require('../search/search-service');
const { log } = require('../audit/audit-logger');
const logger = require('../logger');

/**
 * AI Platform Integration Module
 * Provides standardized interfaces for different AI agents to interact with Alexandria
 */

// Supported AI platforms
const PLATFORMS = new Set([
  'kilo', 'claude', 'gemini', 'codex', 'chatgpt', 'custom'
]);

// Integration capabilities
const CAPABILITIES = {
  filing: ['file_knowledge', 'update_record', 'delete_record'],
  retrieval: ['search_knowledge', 'retrieve_record', 'get_project_context', 'get_record_history'],
  session: ['create_handover', 'get_latest_handover', 'restore_session'],
  project: ['list_projects', 'get_active_project', 'switch_project'],
  admin: ['create_project', 'add_member', 'create_backup'],
};

/**
 * Base class for AI platform adapters
 */
class AIPlatformAdapter {
  constructor(platformName, credentials) {
    if (!PLATFORMS.has(platformName)) {
      throw new Error(`Unsupported platform: ${platformName}`);
    }
    this.platformName = platformName;
    this.credentials = credentials;
    this.sessionToken = null;
    this.principalId = null;
    this.principalType = null;
    this.projectId = null;
    this.permissions = [];
  }

  /**
   * Authenticate with Alexandria using platform-specific credentials
   * Must be implemented by each adapter
   */
  async authenticate() {
    throw new Error('authenticate() must be implemented by adapter');
  }

  /**
   * Get current session context
   */
  getContext() {
    return {
      platform: this.platformName,
      principalId: this.principalId,
      principalType: this.principalType,
      projectId: this.projectId,
      permissions: this.permissions,
      authenticated: !!this.sessionToken,
    };
  }

  /**
   * Verify authentication and return session context
   */
  async verifyAuth() {
    if (!this.sessionToken) {
      await this.authenticate();
    }
    // Validate session
    const validation = sessionService.validateSessionToken('mcp-' + this.sessionToken, this.sessionToken);
    if (!validation.ok) {
      this.sessionToken = null;
      await this.authenticate();
    }
    return this.getContext();
  }

  // ============ Knowledge Filing ============

  async fileKnowledge(params) {
    await this.verifyAuth();
    if (!this.projectId) throw new Error('No active project context');
    if (!this.permissions.includes('record:create')) throw new Error('Missing record:create permission');

    return filing.file({
      ...params,
      principalId: this.principalId,
      principalType: this.principalType,
      projectId: this.projectId,
      ownerId: params.ownerId || this.principalId,
      submittedBy: params.submittedBy || this.principalId,
      source: {
        ...params.source,
        sourceType: params.source?.sourceType || 'AI-AGENT',
        originatingAgent: params.source?.originatingAgent || this.platformName,
        originatingModel: params.source?.originatingModel || this.credentials.model,
      },
      allowGlobal: params.allowGlobal && this.principalType === 'owner',
    });
  }

  async updateRecord(recordId, updates) {
    await this.verifyAuth();
    if (!this.projectId) throw new Error('No active project context');
    if (!this.permissions.includes('record:update')) throw new Error('Missing record:update permission');

    return recordService.updateRecord(
      recordId, this.projectId, updates,
      this.principalId, this.principalType,
      { forceNewVersion: true, changeSummary: updates.changeSummary }
    );
  }

  async deleteRecord(recordId, reason) {
    await this.verifyAuth();
    if (!this.projectId) throw new Error('No active project context');
    if (!this.permissions.includes('record:delete')) throw new Error('Missing record:delete permission');

    return recordService.softDeleteRecord(recordId, this.projectId, this.principalId, this.principalType, reason);
  }

  // ============ Knowledge Retrieval ============

  async searchKnowledge(query, options = {}) {
    await this.verifyAuth();
    if (!this.projectId) throw new Error('No active project context; search requires project scope');
    if (!this.permissions.includes('record:read')) throw new Error('Missing record:read permission');

    const { type = 'fulltext', limit = 25, offset = 0, filters = {} } = options;
    let result;
    if (type === 'exact') {
      result = searchService.exactSearch(this.projectId, { query, field: options.field || 'title', limit, offset, actorId: this.principalId, principalType: this.principalType });
    } else if (type === 'metadata') {
      result = searchService.metadataSearch(this.projectId, { filters, limit, offset, actorId: this.principalId, principalType: this.principalType });
    } else {
      result = searchService.fullTextSearch(this.projectId, { query, limit, offset, actorId: this.principalId, principalType: this.principalType });
    }
    return { projectId: this.projectId, ...result };
  }

  async retrieveRecord(recordId) {
    await this.verifyAuth();
    if (!this.projectId) throw new Error('No active project context');
    if (!this.permissions.includes('record:read')) throw new Error('Missing record:read permission');

    const record = recordService.getRecord(recordId, this.projectId, {
      actorId: this.principalId,
      principalType: this.principalType,
      includeContent: true,
    });
    if (!record) throw new Error('Record not found or not accessible');
    return record;
  }

  async getProjectContext(projectId = null) {
    await this.verifyAuth();
    const targetProjectId = projectId || this.projectId;
    if (!targetProjectId) throw new Error('No project context; provide projectId');
    if (this.principalType !== 'owner' && this.projectId !== targetProjectId) {
      throw new Error('Cross-project context access not permitted');
    }
    if (!this.permissions.includes('record:read')) throw new Error('Missing record:read permission');

    return searchService.projectContext(targetProjectId, { actorId: this.principalId, principalType: this.principalType });
  }

  async getRecordHistory(recordId) {
    await this.verifyAuth();
    if (!this.projectId) throw new Error('No active project context');
    if (!this.permissions.includes('record:read')) throw new Error('Missing record:read permission');

    return searchService.getRecordVersions(recordId, this.projectId);
  }

  // ============ Session & Handover ============

  async createHandover(handoverData) {
    await this.verifyAuth();
    if (!this.projectId && !handoverData.projectId) throw new Error('No project context; provide projectId');
    if (!this.permissions.includes('record:create')) throw new Error('Missing record:create permission');

    const targetProjectId = handoverData.projectId || this.projectId;
    const project = projectService.getProject(targetProjectId);
    if (!project) throw new Error('Project not found');
    if (this.principalType !== 'owner' && this.projectId !== targetProjectId) {
      throw new Error('Cross-project handover creation not permitted');
    }

    const content = [
      `# Handover for Project: ${project.name} (${targetProjectId})`,
      `**Agent/Platform:** ${this.platformName}`,
      `**Principal:** ${this.principalId} (${this.principalType})`,
      `**Created:** ${new Date().toISOString()}`,
      ``,
      `## Current Task`,
      handoverData.task || 'Not specified',
      ``,
      `## Work Completed`,
      handoverData.workCompleted || 'None',
      ``,
      `## Decisions Made`,
      handoverData.decisionsMade || 'None',
      ``,
      `## Relevant Files & Records`,
      (handoverData.relevantFiles || []).length ? handoverData.relevantFiles.map(f => `- ${f}`).join('\n') : 'None',
      ``,
      `## Outstanding Work`,
      handoverData.outstandingWork || 'None',
      ``,
      `## Known Issues`,
      handoverData.knownIssues || 'None',
      ``,
      `## Next Recommended Actions`,
      handoverData.nextActions || 'None',
      ``,
      `## Knowledge References`,
      (handoverData.knowledgeReferences || []).length ? handoverData.knowledgeReferences.map(r => `- ${r}`).join('\n') : 'None',
    ].join('\n');

    const receipt = filing.file({
      principalId: this.principalId,
      principalType: this.principalType,
      projectId: targetProjectId,
      title: `SESSION-HANDOVER: ${handoverData.task?.slice(0, 80) || 'Session Handover'}`,
      recordType: 'SESSION-HANDOVER',
      category: 'SESSION-HANDOVER',
      content,
      classification: 'INTERNAL',
      importance: 'HIGH',
      scope: 'PROJECT',
      ownerId: this.principalId,
      submittedBy: this.principalId,
      source: { sourceType: 'AGENT-HANDOVER', originatingAgent: this.platformName, originatingModel: this.credentials.model },
      tags: ['handover', 'session-continuity', this.platformName],
    });

    if (receipt.status === 'FAILED' || receipt.status === 'ACCESS_DENIED') {
      throw new Error(receipt.reason);
    }
    return { ...receipt, handoverContent: content };
  }

  async getLatestHandover(projectId = null) {
    await this.verifyAuth();
    const targetProjectId = projectId || this.projectId;
    if (!targetProjectId) throw new Error('No project context; provide projectId');
    if (this.principalType !== 'owner' && this.projectId !== targetProjectId) {
      throw new Error('Cross-project handover access not permitted');
    }

    const handovers = searchService.getHandovers(targetProjectId, this.principalId, this.principalType);
    if (!handovers || handovers.length === 0) {
      return { handover: null, message: 'No handover found' };
    }
    const record = recordService.getRecord(handovers[0].record_id, targetProjectId, {
      actorId: this.principalId,
      principalType: this.principalType,
      includeContent: true,
    });
    return { handover: record };
  }

  // ============ Project Management ============

  async listProjects() {
    await this.verifyAuth();
    return this.principalType === 'owner'
      ? projectService.listProjects()
      : projectService.listProjectsForPrincipal(this.principalId);
  }

  async getActiveProject() {
    await this.verifyAuth();
    if (!this.projectId) return null;
    return projectService.getProject(this.projectId);
  }

  async switchProject(projectId) {
    await this.verifyAuth();
    const project = projectService.getProject(projectId);
    if (!project) throw new Error('Project not found');
    if (project.status !== 'active') throw new Error(`Project is ${project.status}`);

    const member = getDb().prepare(
      `SELECT pm.role FROM project_members pm
       WHERE pm.project_id = @projectId AND pm.principal_id = @principalId AND pm.revoked_at IS NULL
         AND (pm.expires_at IS NULL OR pm.expires_at > @now)`
    ).get({ projectId, principalId: this.principalId, now: new Date().toISOString() });

    if (!member && this.principalType !== 'owner') {
      throw new Error('No project membership');
    }

    // Create new session with project context
    const session = sessionService.createSession({
      principalId: this.principalId,
      projectId,
      permissions: this.principalType === 'owner'
        ? require('../auth/authorization').OWNER_PERMISSIONS.slice()
        : require('../auth/authorization').effectivePermissions(this.principalId, projectId),
    });

    this.sessionToken = session.sessionToken;
    this.projectId = projectId;
    this.permissions = session.permissions;
    return this.getContext();
  }

  // ============ Admin ============

  async createProject(params) {
    await this.verifyAuth();
    if (!this.permissions.includes('project:write')) throw new Error('Missing project:write permission');

    return projectService.createProject({
      name: params.name,
      description: params.description,
      ownerId: this.principalId,
      classification: params.classification || 'INTERNAL',
      retentionPolicy: params.retentionPolicy || '90 days',
    });
  }

  async addMember(projectId, principalId, role, expiresAt) {
    await this.verifyAuth();
    if (!this.permissions.includes('project:write')) throw new Error('Missing project:write permission');

    return projectService.addMember(projectId, principalId, role, this.principalId, expiresAt);
  }

  async createBackup() {
    await this.verifyAuth();
    if (!this.permissions.includes('backup:create')) throw new Error('Missing backup:create permission');

    const backupService = require('../backup/backup-service');
    return backupService.createBackup({ actorId: this.principalId });
  }
}

/**
 * Platform-specific adapters
 */

// Kilo Adapter
class KiloAdapter extends AIPlatformAdapter {
  constructor(credentials) {
    super('kilo', credentials);
  }

  async authenticate() {
    // Kilo uses API key or session token
    if (this.credentials.apiKey) {
      // Exchange API key for session
      const principal = principalService.getPrincipalByIdentifier(this.credentials.apiKey);
      if (!principal) throw new Error('Invalid API key');
      
      const session = sessionService.createSession({
        principalId: principal.principal_id,
        projectId: this.credentials.projectId || null,
        permissions: this.principalType === 'owner'
          ? require('../auth/authorization').OWNER_PERMISSIONS.slice()
          : require('../auth/authorization').effectivePermissions(principal.principal_id, this.credentials.projectId),
      });
      
      this.sessionToken = session.sessionToken;
      this.principalId = principal.principal_id;
      this.principalType = principal.principal_type;
      this.projectId = session.project?.project_id || null;
      this.permissions = session.permissions;
    } else if (this.credentials.sessionToken) {
      this.sessionToken = this.credentials.sessionToken;
      const validation = sessionService.resolveSessionFromToken(this.sessionToken);
      if (!validation.ok) throw new Error('Invalid session token');
      this.principalId = validation.principalId;
      this.principalType = validation.principalType;
      this.projectId = validation.projectId;
      this.permissions = validation.permissions;
    } else {
      throw new Error('Kilo adapter requires apiKey or sessionToken');
    }
    return this.getContext();
  }
}

// Claude Adapter (Anthropic)
class ClaudeAdapter extends AIPlatformAdapter {
  constructor(credentials) {
    super('claude', credentials);
  }

  async authenticate() {
    // Claude uses OAuth or API key
    if (this.credentials.oauthToken) {
      // Validate OAuth token with Anthropic, then map to Alexandria principal
      // This is a placeholder - real implementation would call Anthropic's token validation endpoint
      const principal = principalService.getPrincipalByIdentifier(this.credentials.email || 'claude-user');
      if (!principal) {
        // Auto-register if configured
        if (this.credentials.autoRegister) {
          const newPrincipal = principalService.registerPrincipal({
            principalType: 'agent',
            authIdentifier: this.credentials.email || `claude-${crypto.randomUUID()}`,
            password: crypto.randomBytes(32).toString('hex'),
          });
          this.principalId = newPrincipal.principalId;
          this.principalType = newPrincipal.principalType;
        } else {
          throw new Error('Principal not found for Claude user');
        }
      } else {
        this.principalId = principal.principal_id;
        this.principalType = principal.principal_type;
      }
    } else if (this.credentials.sessionToken) {
      this.sessionToken = this.credentials.sessionToken;
      const validation = sessionService.resolveSessionFromToken(this.sessionToken);
      if (!validation.ok) throw new Error('Invalid session token');
      this.principalId = validation.principalId;
      this.principalType = validation.principalType;
      this.projectId = validation.projectId;
      this.permissions = validation.permissions;
      return this.getContext();
    } else {
      throw new Error('Kilo adapter requires apiKey or sessionToken');
    }

    // Create session
    const session = sessionService.createSession({
      principalId: this.principalId,
      projectId: this.credentials.projectId || null,
      permissions: this.principalType === 'owner'
        ? require('../auth/authorization').OWNER_PERMISSIONS.slice()
        : require('../auth/authorization').effectivePermissions(this.principalId, this.credentials.projectId),
    });
    
    this.sessionToken = session.sessionToken;
    this.projectId = session.project?.project_id || null;
    this.permissions = session.permissions;
    return this.getContext();
  }
}

// Gemini Adapter (Google)
class GeminiAdapter extends AIPlatformAdapter {
  constructor(credentials) {
    super('gemini', credentials);
  }

  async authenticate() {
    // Similar to Claude - OAuth or API key
    if (this.credentials.apiKey) {
      const principal = principalService.getPrincipalByIdentifier(this.credentials.apiKey);
      if (!principal) throw new Error('Invalid API key');
      
      const session = sessionService.createSession({
        principalId: principal.principal_id,
        projectId: this.credentials.projectId || null,
        permissions: this.principalType === 'owner'
          ? require('../auth/authorization').OWNER_PERMISSIONS.slice()
          : require('../auth/authorization').effectivePermissions(principal.principal_id, this.credentials.projectId),
      });
      
      this.sessionToken = session.sessionToken;
      this.principalId = principal.principal_id;
      this.principalType = principal.principal_type;
      this.projectId = session.project?.project_id || null;
      this.permissions = session.permissions;
    } else {
      throw new Error('Gemini adapter requires apiKey');
    }
    return this.getContext();
  }
}

// Codex Adapter (OpenAI)
class CodexAdapter extends AIPlatformAdapter {
  constructor(credentials) {
    super('codex', credentials);
  }

  async authenticate() {
    if (this.credentials.sessionToken) {
      this.sessionToken = this.credentials.sessionToken;
      const validation = sessionService.resolveSessionFromToken(this.sessionToken);
      if (!validation.ok) throw new Error('Invalid session token');
      this.principalId = validation.principalId;
      this.principalType = validation.principalType;
      this.projectId = validation.projectId;
      this.permissions = validation.permissions;
    } else {
      throw new Error('Codex adapter requires sessionToken');
    }
    return this.getContext();
  }
}

// ChatGPT Adapter (OpenAI)
class ChatGPTAdapter extends AIPlatformAdapter {
  constructor(credentials) {
    super('chatgpt', credentials);
  }

  async authenticate() {
    // ChatGPT typically uses OAuth
    if (this.credentials.oauthToken) {
      const principal = principalService.getPrincipalByIdentifier(this.credentials.email || 'chatgpt-user');
      if (!principal) {
        if (this.credentials.autoRegister) {
          const newPrincipal = principalService.registerPrincipal({
            principalType: 'agent',
            authIdentifier: this.credentials.email || `chatgpt-${crypto.randomUUID()}`,
            password: crypto.randomBytes(32).toString('hex'),
          });
          this.principalId = newPrincipal.principalId;
          this.principalType = newPrincipal.principalType;
        } else {
          throw new Error('Principal not found for ChatGPT user');
        }
      } else {
        this.principalId = principal.principal_id;
        this.principalType = principal.principal_type;
      }
    } else if (this.credentials.sessionToken) {
      this.sessionToken = this.credentials.sessionToken;
      const validation = sessionService.resolveSessionFromToken(this.sessionToken);
      if (!validation.ok) throw new Error('Invalid session token');
      this.principalId = validation.principalId;
      this.principalType = validation.principalType;
      this.projectId = validation.projectId;
      this.permissions = validation.permissions;
      return this.getContext();
    } else {
      throw new Error('Claude adapter requires oauthToken or sessionToken');
    }

    const session = sessionService.createSession({
      principalId: this.principalId,
      projectId: this.credentials.projectId || null,
      permissions: this.principalType === 'owner'
        ? require('../auth/authorization').OWNER_PERMISSIONS.slice()
        : require('../auth/authorization').effectivePermissions(this.principalId, this.credentials.projectId),
    });
    
    this.sessionToken = session.sessionToken;
    this.projectId = session.project?.project_id || null;
    this.permissions = session.permissions;
    return this.getContext();
  }
}

// Custom/Generic Adapter
class CustomAdapter extends AIPlatformAdapter {
  constructor(credentials) {
    super('custom', credentials);
  }

  async authenticate() {
    if (this.credentials.sessionToken) {
      this.sessionToken = this.credentials.sessionToken;
      const validation = sessionService.resolveSessionFromToken(this.sessionToken);
      if (!validation.ok) throw new Error('Invalid session token');
      this.principalId = validation.principalId;
      this.principalType = validation.principalType;
      this.projectId = validation.projectId;
      this.permissions = validation.permissions;
    } else if (this.credentials.email && this.credentials.password) {
      const auth = principalService.authenticatePrincipal(this.credentials.email, this.credentials.password);
      if (!auth.ok) throw new Error('Authentication failed: ' + auth.reason);
      
      const session = sessionService.createSession({
        principalId: auth.principal.principalId,
        projectId: this.credentials.projectId || null,
        permissions: auth.principal.principalType === 'owner'
          ? require('../auth/authorization').OWNER_PERMISSIONS.slice()
          : require('../auth/authorization').effectivePermissions(auth.principal.principalId, this.credentials.projectId),
      });
      
      this.sessionToken = session.sessionToken;
      this.principalId = auth.principal.principalId;
      this.principalType = auth.principal.principalType;
      this.projectId = session.project?.project_id || null;
      this.permissions = session.permissions;
    } else {
      throw new Error('Custom adapter requires sessionToken or email+password');
    }
    return this.getContext();
  }
}

/**
 * Factory function to create platform adapter
 */
function createAdapter(platformName, credentials) {
  const adapters = {
    kilo: KiloAdapter,
    claude: ClaudeAdapter,
    gemini: GeminiAdapter,
    codex: CodexAdapter,
    chatgpt: ChatGPTAdapter,
    custom: CustomAdapter,
  };

  const AdapterClass = adapters[platformName.toLowerCase()];
  if (!AdapterClass) {
    throw new Error(`Unsupported platform: ${platformName}. Supported: ${Object.keys(adapters).join(', ')}`);
  }

  return new AdapterClass(credentials);
}

/**
 * High-level integration client for programmatic use
 */
class AlexandriaClient {
  constructor(adapter) {
    this.adapter = adapter;
  }

  static async create(platformName, credentials) {
    const adapter = createAdapter(platformName, credentials);
    await adapter.authenticate();
    return new AlexandriaClient(adapter);
  }

  // Delegate all methods to adapter
  getContext() { return this.adapter.getContext(); }
  fileKnowledge(params) { return this.adapter.fileKnowledge(params); }
  updateRecord(recordId, updates) { return this.adapter.updateRecord(recordId, updates); }
  deleteRecord(recordId, reason) { return this.adapter.deleteRecord(recordId, reason); }
  searchKnowledge(query, options) { return this.adapter.searchKnowledge(query, options); }
  retrieveRecord(recordId) { return this.adapter.retrieveRecord(recordId); }
  getProjectContext(projectId) { return this.adapter.getProjectContext(projectId); }
  getRecordHistory(recordId) { return this.adapter.getRecordHistory(recordId); }
  createHandover(data) { return this.adapter.createHandover(data); }
  getLatestHandover(projectId) { return this.adapter.getLatestHandover(projectId); }
  listProjects() { return this.adapter.listProjects(); }
  getActiveProject() { return this.adapter.getActiveProject(); }
  switchProject(projectId) { return this.adapter.switchProject(projectId); }
  createProject(params) { return this.adapter.createProject(params); }
  addMember(projectId, principalId, role, expiresAt) { return this.adapter.addMember(projectId, principalId, role, expiresAt); }
  createBackup() { return this.adapter.createBackup(); }
}

module.exports = {
  AIPlatformAdapter,
  KiloAdapter,
  ClaudeAdapter,
  GeminiAdapter,
  CodexAdapter,
  ChatGPTAdapter,
  CustomAdapter,
  createAdapter,
  AlexandriaClient,
  PLATFORMS,
  CAPABILITIES,
};