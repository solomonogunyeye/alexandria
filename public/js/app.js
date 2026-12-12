// Alexandria Frontend Application
// Vanilla JS module-based frontend for the Alexandria REST API

const API_BASE = '/api/v1';
const STORAGE_KEYS = {
  SESSION_TOKEN: 'alexandria_session_token',
  USER_INFO: 'alexandria_user_info',
  ACTIVE_PROJECT: 'alexandria_active_project',
};

let state = {
  session: null,
  user: null,
  projects: [],
  activeProject: null,
  currentView: 'dashboard',
};

// Utility Functions
async function apiRequest(endpoint, options = {}) {
  const url = `${API_BASE}${endpoint}`;
  const config = {
    credentials: 'include',
    headers: {
      'Content-Type': 'application/json',
      ...options.headers,
    },
    ...options,
  };

  if (config.body && typeof config.body === 'object') {
    config.body = JSON.stringify(config.body);
  }

  try {
    const response = await fetch(url, config);
    const data = await response.json().catch(() => ({}));
    
    if (!response.ok) {
      throw new Error(data.reason || data.error || `HTTP ${response.status}`);
    }
    return data;
  } catch (err) {
    console.error(`API Error (${endpoint}):`, err);
    throw err;
  }
}

function showToast(message, type = 'info') {
  const container = document.getElementById('toast-container');
  const toast = document.createElement('div');
  toast.className = `toast ${type}`;
  toast.innerHTML = `
    <span class="toast-message">${escapeHtml(message)}</span>
    <button class="toast-close" aria-label="Dismiss">&times;</button>
  `;
  toast.querySelector('.toast-close').addEventListener('click', () => toast.remove());
  container.appendChild(toast);
  setTimeout(() => toast.remove(), 5000);
}

function escapeHtml(text) {
  const div = document.createElement('div');
  div.textContent = text;
  return div.innerHTML;
}

function formatDate(dateStr) {
  if (!dateStr) return '-';
  const date = new Date(dateStr);
  return date.toLocaleString(undefined, {
    year: 'numeric', month: 'short', day: 'numeric',
    hour: '2-digit', minute: '2-digit',
  });
}

function formatRelativeTime(dateStr) {
  if (!dateStr) return '-';
  const date = new Date(dateStr);
  const now = new Date();
  const diffMs = now - date;
  const diffMins = Math.floor(diffMs / 60000);
  const diffHours = Math.floor(diffMs / 3600000);
  const diffDays = Math.floor(diffMs / 86400000);
  
  if (diffMins < 1) return 'just now';
  if (diffMins < 60) return `${diffMins}m ago`;
  if (diffHours < 24) return `${diffHours}h ago`;
  if (diffDays < 7) return `${diffDays}d ago`;
  return formatDate(dateStr);
}

// Modal Management
function openModal(title, bodyHtml, footerHtml = '') {
  document.getElementById('modal-title').textContent = title;
  document.getElementById('modal-body').innerHTML = bodyHtml;
  document.getElementById('modal-footer').innerHTML = footerHtml;
  document.getElementById('modal-overlay').classList.remove('hidden');
  document.getElementById('modal').classList.remove('hidden');
  document.body.style.overflow = 'hidden';
}

function closeModal() {
  document.getElementById('modal-overlay').classList.add('hidden');
  document.getElementById('modal').classList.add('hidden');
  document.body.style.overflow = '';
}

document.getElementById('modal-overlay').addEventListener('click', closeModal);
document.querySelector('.modal-close').addEventListener('click', closeModal);

// View Rendering
async function renderView(viewName) {
  state.currentView = viewName;
  document.querySelectorAll('.nav-link').forEach(link => {
    link.classList.toggle('active', link.dataset.view === viewName);
  });

  const content = document.getElementById('main-content');
  
  switch (viewName) {
    case 'dashboard':
      content.innerHTML = await renderDashboard();
      break;
    case 'projects':
      content.innerHTML = await renderProjects();
      break;
    case 'knowledge':
      content.innerHTML = await renderKnowledge();
      break;
    case 'search':
      content.innerHTML = renderSearch();
      break;
    case 'audit':
      content.innerHTML = await renderAudit();
      break;
    case 'backups':
      content.innerHTML = await renderBackups();
      break;
    case 'settings':
      content.innerHTML = renderSettings();
      break;
    default:
      content.innerHTML = renderDashboard();
  }
  
  attachViewListeners(viewName);
}

// Dashboard View
async function renderDashboard() {
  if (!state.activeProject) {
    return `
      <div class="card">
        <div class="card-body">
          <div class="empty-state">
            <div class="empty-state-icon">📁</div>
            <h3>No Active Project</h3>
            <p>Select a project from the dropdown or create a new one to get started.</p>
          </div>
        </div>
      </div>
    `;
  }

  try {
    const [projectContext, recentRecords, stats] = await Promise.all([
      apiRequest(`/projects/${state.activeProject}/context`),
      apiRequest(`/projects/${state.activeProject}/records?limit=5`),
      apiRequest(`/projects/${state.activeProject}`),
    ]).catch(() => [null, { results: [] }, null]);

    const project = stats?.project || (await apiRequest(`/projects/${state.activeProject}`)).project;
    const records = recentRecords?.results || [];
    const context = projectContext || { records: {}, globalKnowledge: [] };

    const recordCounts = {
      decisions: context.records?.decisions?.length || 0,
      constraints: context.records?.constraints?.length || 0,
      issues: context.records?.issues?.length || 0,
      handovers: context.records?.handovers?.length || 0,
      global: context.globalKnowledge?.length || 0,
    };

    return `
      <div class="stats-grid">
        <div class="stat-card">
          <div class="stat-card-header">
            <span class="stat-card-title">Project Records</span>
            <span class="stat-card-icon" style="background: var(--color-primary-light); color: var(--color-primary);">📚</span>
          </div>
          <div class="stat-card-value">${recordCounts.decisions + recordCounts.constraints + recordCounts.issues + recordCounts.handoffs || 0}</div>
        </div>
        <div class="stat-card">
          <div class="stat-card-header">
            <span class="stat-card-title">Open Issues</span>
            <span class="stat-card-icon" style="background: var(--color-warning-light); color: var(--color-warning);">⚠️</span>
          </div>
          <div class="stat-card-value">${recordCounts.issues}</div>
        </div>
        <div class="stat-card">
          <div class="stat-card-header">
            <span class="stat-card-title">Decisions</span>
            <span class="stat-card-icon" style="background: var(--color-success-light); color: var(--color-success);">✅</span>
          </div>
          <div class="stat-card-value">${recordCounts.decisions}</div>
        </div>
        <div class="stat-card">
          <div class="stat-card-header">
            <span class="stat-card-title">Global Knowledge</span>
            <span class="stat-card-icon" style="background: var(--color-bg); color: var(--color-text);">🌐</span>
          </div>
          <div class="stat-card-value">${recordCounts.global}</div>
        </div>
      </div>

      <div class="card">
        <div class="card-header">
          <h2>Recent Knowledge</h2>
          <a href="#" data-view="knowledge" class="btn btn-sm btn-secondary">View All</a>
        </div>
        <div class="card-body">
          ${records.length === 0 ? `
            <div class="empty-state">
              <div class="empty-state-icon">📝</div>
              <h3>No Records Yet</h3>
              <p>Start filing knowledge for this project.</p>
            </div>
          ` : `
            <div class="knowledge-list">
              ${records.map(r => `
                <div class="knowledge-item" data-record-id="${r.record_id}">
                  <div class="knowledge-icon">${getCategoryIcon(r.category)}</div>
                  <div class="knowledge-content">
                    <div class="knowledge-title">${escapeHtml(r.title)}</div>
                    <div class="knowledge-meta">
                      <span class="badge badge-${getBadgeClass(r.classification)}">${r.classification}</span>
                      <span class="badge badge-secondary">${r.category}</span>
                      <span>${formatRelativeTime(r.updated_at)}</span>
                    </div>
                  </div>
                  <div class="knowledge-actions">
                    <button class="btn btn-sm btn-secondary view-record" data-record-id="${r.record_id}">View</button>
                  </div>
                </div>
              `).join('')}
            </div>
          `}
        </div>
      </div>

      ${context.records?.handovers?.length ? `
        <div class="card mt-16">
          <div class="card-header"><h2>Latest Handover</h2></div>
          <div class="card-body">
            <div class="knowledge-item">
              <div class="knowledge-icon">🤝</div>
              <div class="knowledge-content">
                <div class="knowledge-title">${escapeHtml(context.records.handovers[0].title)}</div>
                <div class="knowledge-meta">
                  <span class="badge badge-secondary">SESSION-HANDOVER</span>
                  <span>${formatRelativeTime(context.records.handovers[0].updated_at)}</span>
                </div>
              </div>
              <div class="knowledge-actions">
                <button class="btn btn-sm btn-secondary view-record" data-record-id="${context.records.handovers[0].record_id}">View</button>
              </div>
            </div>
          </div>
        </div>
      ` : ''}
    `;
  } catch (err) {
    console.error('Dashboard error:', err);
    return `<div class="card"><div class="card-body"><p class="error-message">Failed to load dashboard: ${err.message}</p></div></div>`;
  }
}

// Projects View
async function renderProjects() {
  try {
    const data = await apiRequest('/projects');
    state.projects = data.projects || [];

    return `
      <div class="card">
        <div class="card-header">
          <h2>Projects</h2>
          <button class="btn btn-primary" id="create-project-btn">New Project</button>
        </div>
        <div class="card-body">
          ${state.projects.length === 0 ? `
            <div class="empty-state">
              <div class="empty-state-icon">📁</div>
              <h3>No Projects Yet</h3>
              <p>Create your first project to start organizing knowledge.</p>
            </div>
          ` : `
            <div class="table-container">
              <table>
                <thead>
                  <tr>
                    <th>Name</th>
                    <th>Status</th>
                    <th>Classification</th>
                    <th>Owner</th>
                    <th>Created</th>
                    <th>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  ${state.projects.map(p => `
                    <tr data-project-id="${p.project_id}">
                      <td><strong>${escapeHtml(p.name)}</strong></td>
                      <td><span class="badge badge-${getStatusBadgeClass(p.status)}">${p.status}</span></td>
                      <td><span class="badge badge-${getBadgeClass(p.classification)}">${p.classification}</span></td>
                      <td>${p.owner_id}</td>
                      <td>${formatRelativeTime(p.created_at)}</td>
                      <td>
                        <div class="flex gap-8">
                          <button class="btn btn-sm btn-secondary select-project" data-project-id="${p.project_id}" ${state.activeProject === p.project_id ? 'disabled' : ''}>
                            ${state.activeProject === p.project_id ? 'Active' : 'Select'}
                          </button>
                          <button class="btn btn-sm btn-secondary view-project" data-project-id="${p.project_id}">Details</button>
                        </div>
                      </td>
                    </tr>
                  `).join('')}
                </tbody>
              </table>
            </div>
          `}
        </div>
      </div>
    `;
  } catch (err) {
    return `<div class="card"><div class="card-body"><p class="error-message">Failed to load projects: ${err.message}</p></div></div>`;
  }
}

// Knowledge View
async function renderKnowledge() {
  if (!state.activeProject) {
    return `
      <div class="card">
        <div class="card-body">
          <div class="empty-state">
            <div class="empty-state-icon">📁</div>
            <h3>Select a Project</h3>
            <p>Choose a project from the dropdown to view and file knowledge.</p>
          </div>
        </div>
      </div>
    `;
  }

  try {
    const data = await apiRequest(`/projects/${state.activeProject}/records?limit=50`);
    const records = data.results || [];

    return `
      <div class="card">
        <div class="card-header">
          <h2>Knowledge Records</h2>
          <button class="btn btn-primary" id="file-record-btn">File New Record</button>
        </div>
        <div class="card-body">
          ${records.length === 0 ? `
            <div class="empty-state">
              <div class="empty-state-icon">📝</div>
              <h3>No Records Yet</h3>
              <p>File your first knowledge record for this project.</p>
            </div>
          ` : `
            <div class="knowledge-list">
              ${records.map(r => `
                <div class="knowledge-item" data-record-id="${r.record_id}">
                  <div class="knowledge-icon">${getCategoryIcon(r.category)}</div>
                  <div class="knowledge-content flex-1">
                    <div class="knowledge-title">${escapeHtml(r.title)}</div>
                    <div class="knowledge-meta">
                      <span class="badge badge-${getBadgeClass(r.classification)}">${r.classification}</span>
                      <span class="badge badge-secondary">${r.category}</span>
                      <span class="badge badge-secondary">${r.scope}</span>
                      <span class="badge badge-${getLifecycleBadgeClass(r.lifecycle_status)}">${r.lifecycle_status}</span>
                      <span>${formatRelativeTime(r.updated_at)}</span>
                    </div>
                  </div>
                  <div class="knowledge-actions">
                    <button class="btn btn-sm btn-secondary view-record" data-record-id="${r.record_id}">View</button>
                    <button class="btn btn-sm btn-secondary edit-record" data-record-id="${r.record_id}">Edit</button>
                    <button class="btn btn-sm btn-danger delete-record" data-record-id="${r.record_id}">Delete</button>
                  </div>
                </div>
              `).join('')}
            </div>
          `}
        </div>
      </div>
    `;
  } catch (err) {
    return `<div class="card"><div class="card-body"><p class="error-message">Failed to load records: ${err.message}</p></div></div>`;
  }
}

// Search View
function renderSearch() {
  return `
    <div class="card">
      <div class="card-header"><h2>Search Knowledge</h2></div>
      <div class="card-body">
        <form id="search-form" class="search-form">
          <div class="search-form-row">
            <div class="form-group flex-1">
              <label for="search-query">Search Query</label>
              <input type="text" id="search-query" name="query" placeholder="Enter search terms..." required>
            </div>
            <div class="form-group">
              <label for="search-type">Type</label>
              <select id="search-type" name="type">
                <option value="fulltext">Full Text</option>
                <option value="exact">Exact Match</option>
                <option value="metadata">Metadata Filter</option>
              </select>
            </div>
            <div class="form-group">
              <label for="search-limit">Limit</label>
              <input type="number" id="search-limit" name="limit" value="25" min="1" max="200">
            </div>
          </div>
          <div class="search-form-row" id="metadata-filters" style="display: none;">
            <div class="form-group">
              <label for="filter-category">Category</label>
              <input type="text" id="filter-category" name="category" placeholder="Category">
            </div>
            <div class="form-group">
              <label for="filter-classification">Classification</label>
              <select id="filter-classification" name="classification">
                <option value="">Any</option>
                <option value="PUBLIC">PUBLIC</option>
                <option value="INTERNAL">INTERNAL</option>
                <option value="CONFIDENTIAL">CONFIDENTIAL</option>
                <option value="RESTRICTED">RESTRICTED</option>
              </select>
            </div>
            <div class="form-group">
              <label for="filter-scope">Scope</label>
              <select id="filter-scope" name="scope">
                <option value="">Any</option>
                <option value="GLOBAL">GLOBAL</option>
                <option value="PROJECT">PROJECT</option>
                <option value="SHARED">SHARED</option>
                <option value="USER">USER</option>
              </select>
            </div>
          </div>
          <div style="margin-top: 16px;">
            <button type="submit" class="btn btn-primary">Search</button>
          </div>
        </form>
        <div id="search-results"></div>
      </div>
    </div>
  `;
}

// Audit View
async function renderAudit() {
  try {
    const data = await apiRequest('/audit?limit=50');
    const events = data.events || [];

    return `
      <div class="card">
        <div class="card-header"><h2>Audit Log</h2></div>
        <div class="card-body">
          ${events.length === 0 ? `
            <div class="empty-state">
              <div class="empty-state-icon">📋</div>
              <h3>No Audit Events</h3>
              <p>Audit events will appear here as actions are performed.</p>
            </div>
          ` : `
            <div class="table-container">
              <table>
                <thead>
                  <tr>
                    <th>Time</th>
                    <th>Actor</th>
                    <th>Operation</th>
                    <th>Decision</th>
                    <th>Project</th>
                    <th>Details</th>
                  </tr>
                </thead>
                <tbody>
                  ${events.map(e => `
                    <tr>
                      <td>${formatRelativeTime(e.timestamp)}</td>
                      <td>${e.actor_id || '-'}</td>
                      <td><code>${e.operation}</code></td>
                      <td><span class="badge badge-${e.authorization_decision === 'allowed' ? 'success' : 'danger'}">${e.authorization_decision}</span></td>
                      <td>${e.project_id || '-'}</td>
                      <td>${e.reason ? escapeHtml(e.reason) : (e.details ? escapeHtml(JSON.stringify(JSON.parse(e.details))) : '-')}</td>
                    </tr>
                  `).join('')}
                </tbody>
              </table>
            </div>
          `}
        </div>
      </div>
    `;
  } catch (err) {
    return `<div class="card"><div class="card-body"><p class="error-message">Failed to load audit log: ${err.message}</p></div></div>`;
  }
}

// Backups View
async function renderBackups() {
  try {
    const data = await apiRequest('/backup/list');
    const backups = data.backups || [];

    return `
      <div class="card">
        <div class="card-header">
          <h2>Backups</h2>
          <button class="btn btn-primary" id="create-backup-btn">Create Backup</button>
        </div>
        <div class="card-body">
          ${backups.length === 0 ? `
            <div class="empty-state">
              <div class="empty-state-icon">💾</div>
              <h3>No Backups Yet</h3>
              <p>Create your first backup to protect your data.</p>
            </div>
          ` : `
            <div class="table-container">
              <table>
                <thead>
                  <tr>
                    <th>Backup ID</th>
                    <th>Created</th>
                    <th>Records</th>
                    <th>Projects</th>
                    <th>Size</th>
                    <th>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  ${backups.map(b => `
                    <tr>
                      <td><code>${b.backupId}</code></td>
                      <td>${formatDate(b.createdAt)}</td>
                      <td>${b.recordCount}</td>
                      <td>${b.projectCount}</td>
                      <td>${formatBytes(b.size || 0)}</td>
                      <td>
                        <div class="flex gap-8">
                          <button class="btn btn-sm btn-secondary verify-backup" data-backup-id="${b.backupId}">Verify</button>
                          <button class="btn btn-sm btn-danger restore-backup" data-backup-id="${b.backupId}">Restore</button>
                        </div>
                      </td>
                    </tr>
                  `).join('')}
                </tbody>
              </table>
            </div>
          `}
        </div>
      </div>
    `;
  } catch (err) {
    return `<div class="card"><div class="card-body"><p class="error-message">Failed to load backups: ${err.message}</p></div></div>`;
  }
}

// Settings View
function renderSettings() {
  const user = state.user || {};
  return `
    <div class="card">
      <div class="card-header"><h2>Account Settings</h2></div>
      <div class="card-body">
        <form id="settings-form">
          <h3 style="margin-bottom: 16px;">Profile</h3>
          <div class="form-group">
            <label>Principal ID</label>
            <input type="text" value="${user.principalId || '-'}" readonly style="background: var(--color-bg);">
          </div>
          <div class="form-group">
            <label>Email</label>
            <input type="email" value="${user.authIdentifier || '-'}" readonly style="background: var(--color-bg);">
          </div>
          <div class="form-group">
            <label>Type</label>
            <input type="text" value="${user.principalType || '-'}" readonly style="background: var(--color-bg);">
          </div>
          
          <h3 style="margin: 24px 0 16px;">Change Password</h3>
          <div class="form-group">
            <label for="current-password">Current Password</label>
            <input type="password" id="current-password" name="currentPassword" autocomplete="current-password">
          </div>
          <div class="form-group">
            <label for="new-password">New Password (min 12 chars)</label>
            <input type="password" id="new-password" name="newPassword" minlength="12" autocomplete="new-password">
          </div>
          <div class="form-group">
            <label for="confirm-password">Confirm New Password</label>
            <input type="password" id="confirm-password" name="confirmPassword" autocomplete="new-password">
          </div>
          <button type="submit" class="btn btn-primary">Update Password</button>
          <div id="settings-error" class="error-message"></div>
          <div id="settings-success" class="success-message"></div>
        </form>
      </div>
    </div>
  `;
}

// Helper Functions
function getCategoryIcon(category) {
  const icons = {
    'PROJECT-IDENTITY': '🏷️', 'PROJECT-INSTRUCTION': '📋', 'PROJECT-REQUIREMENT': '📝',
    'PROJECT-DECISION': '✅', 'PROJECT-ARCHITECTURE': '🏗️', 'PROJECT-STATUS': '📊',
    'SESSION-HANDOVER': '🤝', 'SESSION-SUMMARY': '📄', 'TECHNICAL-REFERENCE': '🔧',
    'OPERATIONAL-PROCEDURE': '⚙️', 'RESEARCH-FINDING': '🔬',
  };
  return icons[category] || '📄';
}

function getBadgeClass(classification) {
  const classes = { 'PUBLIC': 'success', 'INTERNAL': 'primary', 'CONFIDENTIAL': 'warning', 'RESTRICTED': 'danger' };
  return classes[classification] || 'secondary';
}

function getStatusBadgeClass(status) {
  const classes = { 'active': 'success', 'archived': 'secondary', 'disabled': 'danger' };
  return classes[status] || 'secondary';
}

function getLifecycleBadgeClass(status) {
  const classes = {
    'APPROVED': 'success', 'ACTIVE': 'primary', 'CLASSIFICATION_PENDING': 'warning',
    'UNDER_REVIEW': 'warning', 'SUPERSEDED': 'secondary', 'REVOKED': 'danger',
    'ARCHIVED': 'secondary', 'QUARANTINED': 'danger',
  };
  return classes[status] || 'secondary';
}

function formatBytes(bytes) {
  if (bytes === 0) return '0 B';
  const k = 1024;
  const sizes = ['B', 'KB', 'MB', 'GB'];
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  return parseFloat((bytes / Math.pow(k, i)).toFixed(2)) + ' ' + sizes[i];
}

// View Listeners
function attachViewListeners(viewName) {
  switch (viewName) {
    case 'projects':
      document.getElementById('create-project-btn')?.addEventListener('click', () => openCreateProjectModal());
      document.querySelectorAll('.select-project').forEach(btn => 
        btn.addEventListener('click', (e) => selectProject(e.target.dataset.projectId))
      );
      document.querySelectorAll('.view-project').forEach(btn => 
        btn.addEventListener('click', (e) => openProjectDetailModal(e.target.dataset.projectId))
      );
      break;
    case 'knowledge':
      document.getElementById('file-record-btn')?.addEventListener('click', () => openFileRecordModal());
      document.querySelectorAll('.view-record').forEach(btn => 
        btn.addEventListener('click', (e) => openRecordDetailModal(e.target.dataset.recordId))
      );
      document.querySelectorAll('.edit-record').forEach(btn => 
        btn.addEventListener('click', (e) => openEditRecordModal(e.target.dataset.recordId))
      );
      document.querySelectorAll('.delete-record').forEach(btn => 
        btn.addEventListener('click', (e) => confirmDeleteRecord(e.target.dataset.recordId))
      );
      break;
    case 'search':
      document.getElementById('search-type')?.addEventListener('change', (e) => {
        document.getElementById('metadata-filters').style.display = e.target.value === 'metadata' ? 'flex' : 'none';
      });
      document.getElementById('search-form')?.addEventListener('submit', handleSearch);
      break;
    case 'backups':
      document.getElementById('create-backup-btn')?.addEventListener('click', handleCreateBackup);
      document.querySelectorAll('.verify-backup').forEach(btn => 
        btn.addEventListener('click', (e) => handleVerifyBackup(e.target.dataset.backupId))
      );
      document.querySelectorAll('.restore-backup').forEach(btn => 
        btn.addEventListener('click', (e) => confirmRestoreBackup(e.target.dataset.backupId))
      );
      break;
    case 'settings':
      document.getElementById('settings-form')?.addEventListener('submit', handleSettingsSubmit);
      break;
    case 'dashboard':
      document.querySelectorAll('.view-record').forEach(btn => 
        btn.addEventListener('click', (e) => openRecordDetailModal(e.target.dataset.recordId))
      );
      break;
  }
}

// Modal Handlers
function openCreateProjectModal() {
  openModal('Create Project', `
    <form id="create-project-form">
      <div class="form-group">
        <label for="project-name">Name *</label>
        <input type="text" id="project-name" name="name" required maxlength="200">
      </div>
      <div class="form-group">
        <label for="project-description">Description</label>
        <textarea id="project-description" name="description" rows="3" maxlength="2000"></textarea>
      </div>
      <div class="form-group">
        <label for="project-classification">Classification</label>
        <select id="project-classification" name="classification">
          <option value="INTERNAL">INTERNAL</option>
          <option value="PUBLIC">PUBLIC</option>
          <option value="CONFIDENTIAL">CONFIDENTIAL</option>
          <option value="RESTRICTED">RESTRICTED</option>
        </select>
      </div>
      <div class="form-group">
        <label for="project-retention">Retention Policy</label>
        <input type="text" id="project-retention" name="retentionPolicy" value="90 days">
      </div>
    </form>
  `, `
    <button class="btn btn-secondary" onclick="closeModal()">Cancel</button>
    <button class="btn btn-primary" onclick="handleCreateProjectSubmit()">Create</button>
  `);
}

async function handleCreateProjectSubmit() {
  const form = document.getElementById('create-project-form');
  const data = {
    name: form.name.value,
    description: form.description.value || null,
    classification: form.classification.value,
    retentionPolicy: form.retentionPolicy.value,
  };
  
  try {
    await apiRequest('/projects', { method: 'POST', body: data });
    showToast('Project created successfully', 'success');
    closeModal();
    renderView('projects');
  } catch (err) {
    showToast(err.message, 'error');
  }
}

async function selectProject(projectId) {
  try {
    // Create a session with the project context
    await apiRequest('/auth/login', {
      method: 'POST',
      body: { projectId },
    });
    state.activeProject = projectId;
    localStorage.setItem(STORAGE_KEYS.ACTIVE_PROJECT, projectId);
    updateProjectSelector();
    showToast('Project selected', 'success');
    renderView('dashboard');
  } catch (err) {
    showToast(err.message, 'error');
  }
}

async function openProjectDetailModal(projectId) {
  try {
    const data = await apiRequest(`/projects/${projectId}`);
    const { project, members } = data;
    
    openModal('Project Details', `
      <div class="record-detail">
        <div class="record-header">
          <div>
            <div class="record-title">${escapeHtml(project.name)}</div>
            <div class="record-badges">
              <span class="badge badge-${getStatusBadgeClass(project.status)}">${project.status}</span>
              <span class="badge badge-${getBadgeClass(project.classification)}">${project.classification}</span>
            </div>
          </div>
        </div>
        <div class="record-meta">
          <div class="record-meta-item">
            <span class="record-meta-label">Project ID</span>
            <span class="record-meta-value"><code>${project.project_id}</code></span>
          </div>
          <div class="record-meta-item">
            <span class="record-meta-label">Owner</span>
            <span class="record-meta-value">${project.owner_id}</span>
          </div>
          <div class="record-meta-item">
            <span class="record-meta-label">Retention</span>
            <span class="record-meta-value">${project.retention_policy}</span>
          </div>
          <div class="record-meta-item">
            <span class="record-meta-label">Created</span>
            <span class="record-meta-value">${formatDate(project.created_at)}</span>
          </div>
        </div>
        <h4 style="margin-top: 16px;">Members (${members?.length || 0})</h4>
        ${members?.length ? `
          <div class="table-container">
            <table>
              <thead><tr><th>Principal</th><th>Role</th><th>Granted</th><th>Expires</th></tr></thead>
              <tbody>
                ${members.map(m => `
                  <tr>
                    <td>${m.auth_identifier} (${m.principal_id})</td>
                    <td><span class="badge badge-secondary">${m.role}</span></td>
                    <td>${formatDate(m.granted_at)}</td>
                    <td>${m.expires_at ? formatDate(m.expires_at) : 'Never'}</td>
                  </tr>
                `).join('')}
              </tbody>
            </table>
          </div>
        ` : '<p class="text-muted">No members</p>'}
      </div>
    `, `
      <button class="btn btn-secondary" onclick="closeModal()">Close</button>
      <button class="btn btn-primary" onclick="openAddMemberModal('${project.project_id}')">Add Member</button>
    `);
  } catch (err) {
    showToast(err.message, 'error');
  }
}

function openAddMemberModal(projectId) {
  closeModal();
  openModal('Add Member', `
    <form id="add-member-form">
      <input type="hidden" name="projectId" value="${projectId}">
      <div class="form-group">
        <label for="member-principal-id">Principal ID *</label>
        <input type="text" id="member-principal-id" name="principalId" required>
      </div>
      <div class="form-group">
        <label for="member-role">Role *</label>
        <select id="member-role" name="role" required>
          <option value="project_admin">Project Admin</option>
          <option value="project_contributor">Project Contributor</option>
          <option value="read_only_user">Read-Only User</option>
        </select>
      </div>
      <div class="form-group">
        <label for="member-expires">Expires At (optional)</label>
        <input type="datetime-local" id="member-expires" name="expiresAt">
      </div>
    </form>
  `, `
    <button class="btn btn-secondary" onclick="closeModal()">Cancel</button>
    <button class="btn btn-primary" onclick="handleAddMemberSubmit('${projectId}')">Add</button>
  `);
}

async function handleAddMemberSubmit(projectId) {
  const form = document.getElementById('add-member-form');
  const data = {
    principalId: form.principalId.value,
    role: form.role.value,
    expiresAt: form.expiresAt.value || null,
  };
  
  try {
    await apiRequest(`/projects/${projectId}/members`, { method: 'POST', body: data });
    showToast('Member added', 'success');
    closeModal();
    openProjectDetailModal(projectId);
  } catch (err) {
    showToast(err.message, 'error');
  }
}

function openFileRecordModal() {
  openModal('File Knowledge Record', `
    <form id="file-record-form">
      <div class="form-group">
        <label for="record-title">Title *</label>
        <input type="text" id="record-title" name="title" required maxlength="500">
      </div>
      <div class="form-group">
        <label for="record-type">Record Type *</label>
        <input type="text" id="record-type" name="recordType" value="USER-REFERENCE" required maxlength="100">
      </div>
      <div class="form-group">
        <label for="record-category">Category *</label>
        <input type="text" id="record-category" name="category" value="USER-REFERENCE" required maxlength="100">
      </div>
      <div class="form-group">
        <label for="record-content">Content *</label>
        <textarea id="record-content" name="content" rows="8" required></textarea>
      </div>
      <div class="form-row">
        <div class="form-group">
          <label for="record-classification">Classification</label>
          <select id="record-classification" name="classification">
            <option value="INTERNAL">INTERNAL</option>
            <option value="PUBLIC">PUBLIC</option>
            <option value="CONFIDENTIAL">CONFIDENTIAL</option>
            <option value="RESTRICTED">RESTRICTED</option>
          </select>
        </div>
        <div class="form-group">
          <label for="record-importance">Importance</label>
          <select id="record-importance" name="importance">
            <option value="NORMAL">NORMAL</option>
            <option value="CRITICAL">CRITICAL</option>
            <option value="HIGH">HIGH</option>
            <option value="LOW">LOW</option>
            <option value="TEMPORARY">TEMPORARY</option>
          </select>
        </div>
      </div>
      <div class="form-group">
        <label for="record-scope">Scope</label>
        <select id="record-scope" name="scope">
          <option value="PROJECT">PROJECT</option>
          <option value="GLOBAL">GLOBAL</option>
          <option value="SHARED">SHARED</option>
          <option value="USER">USER</option>
          <option value="QUARANTINED">QUARANTINED</option>
        </select>
      </div>
    </form>
  `, `
    <button class="btn btn-secondary" onclick="closeModal()">Cancel</button>
    <button class="btn btn-primary" onclick="handleFileRecordSubmit()">File Record</button>
  `);
}

async function handleFileRecordSubmit() {
  const form = document.getElementById('file-record-form');
  const data = {
    title: form.title.value,
    recordType: form.recordType.value,
    category: form.category.value,
    content: form.content.value,
    classification: form.classification.value,
    importance: form.importance.value,
    scope: form.scope.value,
  };
  
  try {
    const result = await apiRequest('/knowledge', { method: 'POST', body: data });
    showToast(`Record ${result.receipt.status}: ${result.receipt.reason}`, result.receipt.status === 'SAVED' ? 'success' : 'warning');
    closeModal();
    renderView('knowledge');
  } catch (err) {
    showToast(err.message, 'error');
  }
}

async function openRecordDetailModal(recordId) {
  if (!state.activeProject) return;
  
  try {
    const data = await apiRequest(`/knowledge/${recordId}?projectId=${state.activeProject}`);
    const record = data.record;
    
    openModal(record.title, `
      <div class="record-detail">
        <div class="record-header">
          <div class="record-title">${escapeHtml(record.title)}</div>
          <div class="record-badges">
            <span class="badge badge-${getBadgeClass(record.classification)}">${record.classification}</span>
            <span class="badge badge-secondary">${record.category}</span>
            <span class="badge badge-secondary">${record.scope}</span>
            <span class="badge badge-${getLifecycleBadgeClass(record.lifecycle_status)}">${record.lifecycle_status}</span>
            <span class="badge badge-secondary">v${record.version}</span>
          </div>
        </div>
        <div class="record-meta">
          <div class="record-meta-item"><span class="record-meta-label">Record ID</span><span class="record-meta-value"><code>${record.record_id}</code></span></div>
          <div class="record-meta-item"><span class="record-meta-label">Type</span><span class="record-meta-value">${record.record_type}</span></div>
          <div class="record-meta-item"><span class="record-meta-label">Owner</span><span class="record-meta-value">${record.owner_id}</span></div>
          <div class="record-meta-item"><span class="record-meta-label">Created</span><span class="record-meta-value">${formatDate(record.created_at)}</span></div>
          <div class="record-meta-item"><span class="record-meta-label">Updated</span><span class="record-meta-value">${formatDate(record.updated_at)}</span></div>
          <div class="record-meta-item"><span class="record-meta-label">Content Hash</span><span class="record-meta-value"><code>${record.content_hash.slice(0, 16)}...</code></span></div>
        </div>
        <div>
          <h4>Content</h4>
          <pre class="record-content" style="background: var(--color-bg); padding: 16px; border-radius: var(--radius-md); overflow-x: auto; max-height: 400px;">${escapeHtml(record.content)}</pre>
        </div>
        <div class="record-versions">
          <h4>Version History</h4>
          <button class="btn btn-sm btn-secondary" onclick="openVersionHistoryModal('${record.record_id}')">View Full History</button>
        </div>
      </div>
    `, `
      <button class="btn btn-secondary" onclick="closeModal()">Close</button>
      <button class="btn btn-primary" onclick="openEditRecordModal('${record.record_id}')">Edit</button>
    `);
  } catch (err) {
    showToast(err.message, 'error');
  }
}

async function openVersionHistoryModal(recordId) {
  if (!state.activeProject) return;
  
  try {
    const data = await apiRequest(`/knowledge/${recordId}/versions?projectId=${state.activeProject}`);
    closeModal();
    openModal('Version History', `
      <div class="table-container">
        <table>
          <thead><tr><th>Version</th><th>Content Hash</th><th>Size</th><th>Created</th><th>By</th><th>Summary</th></tr></thead>
          <tbody>
            ${data.versions.map(v => `
              <tr>
                <td><strong>v${v.version_number}</strong>${v.version_id === 'current' ? ' <span class="badge badge-primary">Current</span>' : ''}</td>
                <td><code>${v.content_hash.slice(0, 16)}...</code></td>
                <td>${formatBytes(v.content_size)}</td>
                <td>${formatDate(v.created_at)}</td>
                <td>${v.created_by || '-'}</td>
                <td>${escapeHtml(v.change_summary || '')}</td>
              </tr>
            `).join('')}
          </tbody>
        </table>
      </div>
    `, `<button class="btn btn-secondary" onclick="closeModal()">Close</button>`);
  } catch (err) {
    showToast(err.message, 'error');
  }
}

function openEditRecordModal(recordId) {
  closeModal();
  openModal('Edit Record', `
    <form id="edit-record-form">
      <input type="hidden" name="recordId" value="${recordId}">
      <div class="form-group">
        <label for="edit-title">Title</label>
        <input type="text" id="edit-title" name="title" maxlength="500">
      </div>
      <div class="form-group">
        <label for="edit-content">Content</label>
        <textarea id="edit-content" name="content" rows="8"></textarea>
      </div>
      <div class="form-group">
        <label for="edit-classification">Classification</label>
        <select id="edit-classification" name="classification">
          <option value="">No change</option>
          <option value="PUBLIC">PUBLIC</option>
          <option value="INTERNAL">INTERNAL</option>
          <option value="CONFIDENTIAL">CONFIDENTIAL</option>
          <option value="RESTRICTED">RESTRICTED</option>
        </select>
      </div>
      <div class="form-group">
        <label for="edit-summary">Change Summary *</label>
        <input type="text" id="edit-summary" name="changeSummary" required placeholder="Describe the changes">
      </div>
    </form>
  `, `
    <button class="btn btn-secondary" onclick="closeModal()">Cancel</button>
    <button class="btn btn-primary" onclick="handleEditRecordSubmit('${recordId}')">Save</button>
  `);
}

async function handleEditRecordSubmit(recordId) {
  const form = document.getElementById('edit-record-form');
  const data = { changeSummary: form.changeSummary.value };
  if (form.title.value) data.title = form.title.value;
  if (form.content.value) data.content = form.content.value;
  if (form.classification.value) data.classification = form.classification.value;
  
  try {
    await apiRequest(`/knowledge/${recordId}`, { method: 'PATCH', body: data });
    showToast('Record updated', 'success');
    closeModal();
    renderView('knowledge');
  } catch (err) {
    showToast(err.message, 'error');
  }
}

function confirmDeleteRecord(recordId) {
  if (!confirm('Are you sure you want to delete this record? This action cannot be undone.')) return;
  handleDeleteRecord(recordId);
}

async function handleDeleteRecord(recordId) {
  try {
    await apiRequest(`/knowledge/${recordId}`, { method: 'DELETE', body: { reason: 'Deleted via UI' } });
    showToast('Record deleted', 'success');
    renderView('knowledge');
  } catch (err) {
    showToast(err.message, 'error');
  }
}

async function handleSearch(e) {
  e.preventDefault();
  if (!state.activeProject) {
    showToast('Please select a project first', 'warning');
    return;
  }
  
  const form = e.target;
  const data = {
    query: form.query.value,
    type: form.type.value,
    limit: parseInt(form.limit.value) || 25,
  };
  
  if (form.type.value === 'metadata') {
    if (form.category.value) data.category = form.category.value;
    if (form.classification.value) data.classification = form.classification.value;
    if (form.scope.value) data.scope = form.scope.value;
  }
  
  try {
    const result = await apiRequest('/search', { method: 'GET' }); // We'll use POST with query params
    // Actually search uses GET with query params
    const params = new URLSearchParams(data);
    const searchResult = await apiRequest(`/search?${params}&projectId=${state.activeProject}`);
    renderSearchResults(searchResult);
  } catch (err) {
    showToast(err.message, 'error');
  }
}

function renderSearchResults(result) {
  const container = document.getElementById('search-results');
  const records = result.results || [];
  
  container.innerHTML = records.length === 0 ? `
    <div class="empty-state mt-16">
      <div class="empty-state-icon">🔍</div>
      <h3>No Results</h3>
      <p>Try adjusting your search terms or filters.</p>
    </div>
  ` : `
    <div style="margin-bottom: 16px; color: var(--color-text-muted);">
      Showing ${records.length} of ${result.total} results
    </div>
    <div class="knowledge-list">
      ${records.map(r => `
        <div class="knowledge-item" data-record-id="${r.record_id}">
          <div class="knowledge-icon">${getCategoryIcon(r.category)}</div>
          <div class="knowledge-content flex-1">
            <div class="knowledge-title">${escapeHtml(r.title)}</div>
            <div class="knowledge-meta">
              <span class="badge badge-${getBadgeClass(r.classification)}">${r.classification}</span>
              <span class="badge badge-secondary">${r.category}</span>
              <span class="badge badge-secondary">${r.scope}</span>
            </div>
          </div>
          <div class="knowledge-actions">
            <button class="btn btn-sm btn-secondary view-record" data-record-id="${r.record_id}">View</button>
          </div>
        </div>
      `).join('')}
    </div>
  `;
  
  container.querySelectorAll('.view-record').forEach(btn => 
    btn.addEventListener('click', (e) => openRecordDetailModal(e.target.dataset.recordId))
  );
}

async function handleCreateBackup() {
  try {
    showToast('Creating backup...', 'info');
    const result = await apiRequest('/backup', { method: 'POST', body: { actorId: state.user.principalId } });
    showToast(`Backup created: ${result.backupId}`, 'success');
    renderView('backups');
  } catch (err) {
    showToast(err.message, 'error');
  }
}

async function handleVerifyBackup(backupId) {
  try {
    showToast('Verifying backup...', 'info');
    const result = await apiRequest('/backup/verify', { method: 'POST', body: { backupId } });
    showToast(result.valid ? 'Backup verified successfully' : `Verification failed: ${result.reason}`, result.valid ? 'success' : 'error');
  } catch (err) {
    showToast(err.message, 'error');
  }
}

function confirmRestoreBackup(backupId) {
  if (!confirm('WARNING: This will restore the entire database from the backup, overwriting all current data. Are you sure?')) return;
  handleRestoreBackup(backupId);
}

async function handleRestoreBackup(backupId) {
  try {
    showToast('Restoring backup...', 'info');
    const result = await apiRequest('/backup/restore', { method: 'POST', body: { backupId, actorId: state.user.principalId } });
    showToast('Backup restored successfully', 'success');
    // Reload everything
    await initializeApp();
  } catch (err) {
    showToast(err.message, 'error');
  }
}

async function handleSettingsSubmit(e) {
  e.preventDefault();
  const form = e.target;
  if (form.newPassword.value !== form.confirmPassword.value) {
    showToast('Passwords do not match', 'error');
    return;
  }
  if (form.newPassword.value.length < 12) {
    showToast('Password must be at least 12 characters', 'error');
    return;
  }
  
  try {
    await apiRequest('/principals/password', { method: 'POST', body: {
      currentPassword: form.currentPassword.value,
      newPassword: form.newPassword.value,
    }});
    showToast('Password updated', 'success');
    form.reset();
  } catch (err) {
    showToast(err.message, 'error');
  }
}

// Authentication
async function handleLogin(e) {
  e.preventDefault();
  const form = e.target;
  try {
    const data = await apiRequest('/auth/login', {
      method: 'POST',
      body: {
        authIdentifier: form.email.value,
        password: form.password.value,
        projectId: form.projectId.value || undefined,
      },
    });
    state.session = data;
    state.user = data.principal;
    state.activeProject = data.project?.project_id || null;
    localStorage.setItem(STORAGE_KEYS.SESSION_TOKEN, data.sessionId);
    localStorage.setItem(STORAGE_KEYS.USER_INFO, JSON.stringify(state.user));
    if (state.activeProject) localStorage.setItem(STORAGE_KEYS.ACTIVE_PROJECT, state.activeProject);
    showAuthScreen(false);
    await initializeApp();
  } catch (err) {
    document.getElementById('login-error').textContent = err.message;
  }
}

async function handleRegister(e) {
  e.preventDefault();
  const form = e.target;
  try {
    await apiRequest('/principals', {
      method: 'POST',
      body: {
        principalType: form.principalType.value,
        authIdentifier: form.authIdentifier.value,
        password: form.password.value,
      },
    });
    showToast('Registration successful. Please login.', 'success');
    document.querySelector('.tab-btn[data-tab="login"]').click();
    form.reset();
  } catch (err) {
    document.getElementById('register-error').textContent = err.message;
  }
}

async function handleLogout() {
  try {
    if (state.session?.sessionId) {
      await apiRequest('/auth/logout', { method: 'POST' });
    }
  } catch (err) {
    console.error('Logout error:', err);
  }
  state = { session: null, user: null, projects: [], activeProject: null, currentView: 'dashboard' };
  localStorage.removeItem(STORAGE_KEYS.SESSION_TOKEN);
  localStorage.removeItem(STORAGE_KEYS.USER_INFO);
  localStorage.removeItem(STORAGE_KEYS.ACTIVE_PROJECT);
  showAuthScreen(true);
}

function showAuthScreen(show) {
  document.getElementById('auth-screen').classList.toggle('hidden', !show);
  document.getElementById('main-screen').classList.toggle('hidden', show);
}

// Initialize
async function initializeApp() {
  // Load user info
  state.user = JSON.parse(localStorage.getItem(STORAGE_KEYS.USER_INFO) || 'null');
  state.activeProject = localStorage.getItem(STORAGE_KEYS.ACTIVE_PROJECT);
  
  if (!state.user) {
    showAuthScreen(true);
    return;
  }
  
  // Verify session
  try {
    const data = await apiRequest('/auth/session');
    state.session = data;
    state.user = data.principal;
    state.activeProject = data.project?.project_id || state.activeProject;
    localStorage.setItem(STORAGE_KEYS.USER_INFO, JSON.stringify(state.user));
    if (state.activeProject) localStorage.setItem(STORAGE_KEYS.ACTIVE_PROJECT, state.activeProject);
  } catch (err) {
    // Session expired
    localStorage.removeItem(STORAGE_KEYS.SESSION_TOKEN);
    localStorage.removeItem(STORAGE_KEYS.USER_INFO);
    localStorage.removeItem(STORAGE_KEYS.ACTIVE_PROJECT);
    showAuthScreen(true);
    return;
  }
  
  showAuthScreen(false);
  updateUserInfo();
  await loadProjects();
  updateProjectSelector();
  renderView('dashboard');
}

function updateUserInfo() {
  const el = document.getElementById('user-info');
  if (state.user) {
    el.textContent = `${state.user.authIdentifier} (${state.user.principalType})`;
  }
}

async function loadProjects() {
  try {
    const data = await apiRequest('/projects');
    state.projects = data.projects || [];
  } catch (err) {
    console.error('Failed to load projects:', err);
  }
}

function updateProjectSelector() {
  const select = document.getElementById('project-select');
  select.innerHTML = '<option value="">Select Project...</option>';
  state.projects.forEach(p => {
    const opt = document.createElement('option');
    opt.value = p.project_id;
    opt.textContent = p.name;
    if (p.project_id === state.activeProject) opt.selected = true;
    select.appendChild(opt);
  });
  select.disabled = state.projects.length === 0;
}

select.addEventListener('change', (e) => {
  if (e.target.value) selectProject(e.target.value);
});

// Event Listeners
document.addEventListener('DOMContentLoaded', () => {
  // Auth forms
  document.getElementById('login-form').addEventListener('submit', handleLogin);
  document.getElementById('register-form').addEventListener('submit', handleRegister);
  
  // Auth tabs
  document.querySelectorAll('.tab-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('.tab-btn').forEach(b => b.classList.remove('active'));
      document.querySelectorAll('.auth-form').forEach(f => f.classList.remove('active'));
      btn.classList.add('active');
      document.getElementById(`${btn.dataset.tab}-form`).classList.add('active');
    });
  });
  
  // Logout
  document.getElementById('logout-btn').addEventListener('click', handleLogout);
  
  // Navigation
  document.querySelectorAll('.nav-link').forEach(link => {
    link.addEventListener('click', (e) => {
      e.preventDefault();
      renderView(e.currentTarget.dataset.view);
    });
  });
  
  // Initialize
  initializeApp();
});

// Export for inline handlers
window.openCreateProjectModal = openCreateProjectModal;
window.handleCreateProjectSubmit = handleCreateProjectSubmit;
window.openAddMemberModal = openAddMemberModal;
window.handleAddMemberSubmit = handleAddMemberSubmit;
window.openFileRecordModal = openFileRecordModal;
window.handleFileRecordSubmit = handleFileRecordSubmit;
window.openRecordDetailModal = openRecordDetailModal;
window.openVersionHistoryModal = openVersionHistoryModal;
window.openEditRecordModal = openEditRecordModal;
window.handleEditRecordSubmit = handleEditRecordSubmit;
window.handleDeleteRecord = handleDeleteRecord;
window.handleCreateBackup = handleCreateBackup;
window.handleVerifyBackup = handleVerifyBackup;
window.handleRestoreBackup = handleRestoreBackup;
window.handleSettingsSubmit = handleSettingsSubmit;