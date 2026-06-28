// Admin Panel Logic (Standalone ES Module)

let adminUsersList = [];
let activeViewUserId = null;

// Bind UI actions to window object for inline HTML onclick handlers
window.switchAdminTab = switchAdminTab;
window.filterAdminUsers = filterAdminUsers;
window.saveAdminSettings = saveAdminSettings;
window.handleCreateAdmin = handleCreateAdmin;
window.deleteUserAccount = deleteUserAccount;
window.viewUserVault = viewUserVault;
window.closeAdminUserModal = closeAdminUserModal;
window.deleteUserItem = deleteUserItem;
window.handleAdminLogout = handleAdminLogout;
window.downloadDatabaseBackup = downloadDatabaseBackup;
window.purgeDecoyItems = purgeDecoyItems;
window.revokeSession = revokeSession;
window.seedMockDecoyData = seedMockDecoyData;
window.loadAdminLogs = loadAdminLogs;
window.clearAdminLogs = clearAdminLogs;
window.toggleUserSuspension = toggleUserSuspension;

document.addEventListener('DOMContentLoaded', () => {
  loadSystemConfig();
  checkAdminSession();
});

// Toast notification helper
function showToast(message, type = 'info') {
  const container = document.getElementById('toast-container');
  if (!container) return;

  const toast = document.createElement('div');
  toast.className = `toast toast-${type}`;
  toast.style.display = 'flex';
  toast.style.justifyContent = 'space-between';
  toast.style.alignItems = 'center';
  toast.style.gap = '10px';
  toast.innerHTML = `
    <span>${message}</span>
    <button style="background:transparent; border:none; color:inherit; font-size:1.1rem; cursor:pointer;" onclick="this.parentElement.remove()">&times;</button>
  `;
  container.appendChild(toast);

  setTimeout(() => {
    toast.style.transition = 'opacity 0.3s ease';
    toast.style.opacity = '0';
    setTimeout(() => toast.remove(), 300);
  }, 4000);
}

// Check if logged in or setup is needed
async function checkAdminSession() {
  const token = localStorage.getItem('adminToken');
  const username = localStorage.getItem('adminUsername');
  const expires = localStorage.getItem('adminTokenExpires');

  if (token && username && expires && Date.now() < parseInt(expires, 10)) {
    sessionStorage.setItem('adminToken', token);
    sessionStorage.setItem('adminUsername', username);
    document.getElementById('admin-username-display').textContent = username;
    const initials = username.substring(0, 2).toUpperCase();
    const avatarEl = document.getElementById('admin-avatar-initials');
    if (avatarEl) avatarEl.textContent = initials;
    showScreen('admin-dashboard-screen');
    switchAdminTab('stats');
  } else {
    localStorage.removeItem('adminToken');
    localStorage.removeItem('adminUsername');
    localStorage.removeItem('adminTokenExpires');
    sessionStorage.removeItem('adminToken');
    sessionStorage.removeItem('adminUsername');

    // Check if system requires master admin setup
    try {
      const res = await fetch('/api/admin/check-setup');
      const data = await res.json();
      if (data.setupRequired) {
        showScreen('admin-setup-screen');
      } else {
        showScreen('admin-login-screen');
      }
    } catch (e) {
      console.error(e);
      showScreen('admin-login-screen');
    }
  }
}

function showScreen(screenId) {
  document.getElementById('admin-setup-screen').style.display = 'none';
  document.getElementById('admin-login-screen').style.display = 'none';
  document.getElementById('admin-dashboard-screen').style.display = 'none';

  const target = document.getElementById(screenId);
  if (screenId === 'admin-dashboard-screen') {
    target.style.display = 'flex';
  } else {
    target.style.display = 'flex';
  }
}

// Master Admin Setup Submission
window.handleAdminSetup = async function(e) {
  e.preventDefault();
  const username = document.getElementById('setup-username').value.trim();
  const password = document.getElementById('setup-password').value;

  if (username.length < 3) {
    showToast('Username must be at least 3 characters', 'error');
    return;
  }
  if (password.length < 8) {
    showToast('Password must be at least 8 characters', 'error');
    return;
  }

  try {
    const res = await fetch('/api/admin/register', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username, password })
    });
    const data = await res.json();
    if (res.ok) {
      showToast('Master Administrator created successfully!', 'success');
      document.getElementById('admin-setup-form').reset();
      showScreen('admin-login-screen');
    } else {
      showToast(data.error || 'Setup failed', 'error');
    }
  } catch (err) {
    console.error(err);
    showToast('Network error during setup', 'error');
  }
}

// Admin Login Submission
window.handleAdminLogin = async function(e) {
  e.preventDefault();
  const username = document.getElementById('login-username').value.trim();
  const password = document.getElementById('login-password').value;

  try {
    const res = await fetch('/api/admin/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username, password })
    });
    const data = await res.json();
    if (res.ok) {
      const expiresAt = Date.now() + 24 * 60 * 60 * 1000;
      localStorage.setItem('adminToken', data.token);
      localStorage.setItem('adminUsername', data.username);
      localStorage.setItem('adminTokenExpires', String(expiresAt));

      sessionStorage.setItem('adminToken', data.token);
      sessionStorage.setItem('adminUsername', data.username);
      document.getElementById('admin-username-display').textContent = data.username;
      const initials = data.username.substring(0, 2).toUpperCase();
      const avatarEl = document.getElementById('admin-avatar-initials');
      if (avatarEl) avatarEl.textContent = initials;
      
      showToast('Unlock verified. Welcome to Admin Panel.', 'success');
      document.getElementById('admin-login-form').reset();
      showScreen('admin-dashboard-screen');
      switchAdminTab('stats');
    } else {
      showToast(data.error || 'Invalid admin credentials', 'error');
    }
  } catch (err) {
    console.error(err);
    showToast('Network error during authentication', 'error');
  }
}

// Logout Admin
function handleAdminLogout() {
  localStorage.removeItem('adminToken');
  localStorage.removeItem('adminUsername');
  localStorage.removeItem('adminTokenExpires');
  sessionStorage.removeItem('adminToken');
  sessionStorage.removeItem('adminUsername');
  showScreen('admin-login-screen');
  showToast('Admin session locked.', 'info');
}

// Tab switcher
async function switchAdminTab(tab, e) {
  if (e) e.preventDefault();
  document.querySelectorAll('.admin-tab-content').forEach(c => c.classList.remove('active'));
  document.querySelectorAll('.sidebar-menu .menu-item').forEach(b => b.classList.remove('active'));

  document.getElementById(`admin-view-${tab}`).classList.add('active');
  document.getElementById(`admin-tab-${tab}`).classList.add('active');

  if (tab === 'stats') {
    await loadAdminStats();
  } else if (tab === 'users') {
    await loadAdminUsers();
  } else if (tab === 'policies') {
    await loadAdminSettings();
  } else if (tab === 'branding') {
    await loadAdminSettings();
  } else if (tab === 'admins') {
    // static view
  } else if (tab === 'maintenance') {
    await loadActiveSessions();
  } else if (tab === 'logs') {
    await loadAdminLogs();
  }
}

// Load stats
async function loadAdminStats() {
  const token = sessionStorage.getItem('adminToken');
  if (!token) return;

  try {
    const res = await fetch('/api/admin/stats', {
      headers: { 'Authorization': `Bearer ${token}` }
    });
    if (!res.ok) throw new Error('Failed to load statistics');

    const data = await res.json();
    document.getElementById('admin-stat-users').textContent = data.totalUsers;
    document.getElementById('admin-stat-items').textContent = data.totalItems;
    document.getElementById('admin-stat-sessions').textContent = data.activeSessions;
    document.getElementById('admin-stat-dbsize').textContent = formatBytes(data.dbSize);

    document.getElementById('admin-breakdown-login').textContent = data.breakdown.login;
    document.getElementById('admin-breakdown-card').textContent = data.breakdown.card;
    document.getElementById('admin-breakdown-note').textContent = data.breakdown.note;
    document.getElementById('admin-breakdown-identity').textContent = data.breakdown.identity;

    document.getElementById('admin-stat-decoy-count').textContent = data.decoyCount;
    document.getElementById('admin-stat-files-count').textContent = data.filesCount;
    document.getElementById('admin-stat-files-size').textContent = formatBytes(data.filesSizeEst);
  } catch (err) {
    console.error(err);
    showToast('Error loading stats metrics', 'error');
  }
}

// Load users list
async function loadAdminUsers() {
  const token = sessionStorage.getItem('adminToken');
  if (!token) return;

  try {
    const res = await fetch('/api/admin/users', {
      headers: { 'Authorization': `Bearer ${token}` }
    });
    if (!res.ok) throw new Error('Failed to load user directories');

    adminUsersList = await res.json();
    document.getElementById('admin-users-count').textContent = adminUsersList.length;
    renderAdminUsersTable(adminUsersList);
  } catch (err) {
    console.error(err);
    showToast('Error retrieving account registry', 'error');
  }
}

function renderAdminUsersTable(users) {
  const tbody = document.getElementById('admin-users-table-body');
  if (!tbody) return;
  tbody.innerHTML = '';

  if (users.length === 0) {
    tbody.innerHTML = `
      <tr>
        <td colspan="6" style="text-align: center; padding: 30px; color: var(--text-muted);">
          No user accounts found.
        </td>
      </tr>
    `;
    return;
  }

  const currentUsername = sessionStorage.getItem('adminUsername');

  users.forEach(user => {
    const tr = document.createElement('tr');
    tr.style.borderBottom = '1px solid var(--border-glass)';

    const isSelf = user.username === currentUsername;
    const dateStr = new Date(user.created_at).toLocaleDateString(undefined, {
      year: 'numeric',
      month: 'short',
      day: 'numeric'
    });

    const isUserAdmin = user.is_admin === 1;

    const decoyBadge = isUserAdmin
      ? `<span class="badge-disabled" style="opacity: 0.5;">N/A</span>`
      : (user.decoy_enabled ? `<span class="badge-enabled">Armed</span>` : `<span class="badge-disabled">Disabled</span>`);

    const roleBadge = isUserAdmin
      ? `<span class="role-badge admin">Admin</span>`
      : `<span class="role-badge user">Vault User</span>`;

    const suspensionBadge = user.is_suspended === 1
      ? ` <span class="role-badge danger" style="background: rgba(239, 68, 68, 0.2); color: #fca5a5; border: 1px solid rgba(239, 68, 68, 0.4); margin-left: 5px;">Suspended</span>`
      : '';

    const itemsButton = isUserAdmin
      ? `<span style="font-size:0.85rem; color:var(--text-muted); padding: 2px 8px;">No Vault</span>`
      : `<button class="btn btn-dashed" style="padding: 2px 8px; font-size: 0.8rem;" onclick="viewUserVault('${user.id}', '${escapeJSString(user.username)}')">${user.item_count} items</button>`;

    let suspendBtn = '';
    if (isSelf) {
      suspendBtn = `<button class="btn btn-secondary btn-icon-only" disabled title="Cannot suspend yourself" style="opacity: 0.5; margin-right: 5px;"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="11" width="18" height="11" rx="2" ry="2"></rect><path d="M7 11V7a5 5 0 0 1 10 0v4"></path></svg></button>`;
    } else if (isUserAdmin) {
      suspendBtn = `<button class="btn btn-secondary btn-icon-only" disabled title="Administrators cannot be suspended" style="opacity: 0.5; margin-right: 5px;"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="11" width="18" height="11" rx="2" ry="2"></rect><path d="M7 11V7a5 5 0 0 1 10 0v4"></path></svg></button>`;
    } else if (user.is_suspended === 1) {
      suspendBtn = `<button class="btn btn-secondary btn-icon-only" onclick="toggleUserSuspension('${user.id}', false, '${escapeJSString(user.username)}')" title="Unsuspend Account" style="margin-right: 5px; color: var(--success); background: rgba(16, 185, 129, 0.1); border-color: rgba(16, 185, 129, 0.3);"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="11" width="18" height="11" rx="2" ry="2"></rect><path d="M7 11V7a5 5 0 0 1 10 0v4"></path></svg></button>`;
    } else {
      suspendBtn = `<button class="btn btn-secondary btn-icon-only" onclick="toggleUserSuspension('${user.id}', true, '${escapeJSString(user.username)}')" title="Suspend Account" style="margin-right: 5px; color: var(--warning); background: rgba(245, 158, 11, 0.1); border-color: rgba(245, 158, 11, 0.3);"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="11" width="18" height="11" rx="2" ry="2"></rect><path d="M7 11V7a5 5 0 0 1 9.9-1"></path></svg></button>`;
    }

    const deleteBtn = isSelf
      ? `<button class="btn btn-danger btn-icon-only" disabled title="Cannot delete your own account" style="opacity: 0.5; margin-right: 5px;"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><line x1="18" y1="6" x2="6" y2="18"></line><line x1="6" y1="6" x2="18" y2="18"></line></svg></button>`
      : `<button class="btn btn-danger btn-icon-only" onclick="deleteUserAccount('${user.id}', '${escapeJSString(user.username)}')" title="Delete User Account" style="margin-right: 5px;"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="3 6 5 6 21 6"></polyline><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"></path><line x1="10" y1="11" x2="10" y2="17"></line><line x1="14" y1="11" x2="14" y2="17"></line></svg></button>`;

    tr.innerHTML = `
      <td style="padding: 12px 15px; font-weight: 500;">
        ${escapeHTML(user.username)} ${isSelf ? ' <span style="font-size:0.75rem; color:var(--primary);">(You)</span>' : ''}
      </td>
      <td style="padding: 12px 15px; color: var(--text-secondary);">${dateStr}</td>
      <td style="padding: 12px 15px;">${itemsButton}</td>
      <td style="padding: 12px 15px;">${decoyBadge}</td>
      <td style="padding: 12px 15px; display: flex; align-items: center;">${roleBadge}${suspensionBadge}</td>
      <td style="padding: 12px 15px; text-align: right; white-space: nowrap;">
        ${suspendBtn}${deleteBtn}
      </td>
    `;
    tbody.appendChild(tr);
  });
}

function filterAdminUsers() {
  const query = document.getElementById('admin-users-search').value.trim().toLowerCase();
  if (!query) {
    renderAdminUsersTable(adminUsersList);
    return;
  }
  const filtered = adminUsersList.filter(u => u.username.toLowerCase().includes(query));
  renderAdminUsersTable(filtered);
}

// Delete user account
async function deleteUserAccount(userId, username) {
  const token = sessionStorage.getItem('adminToken');
  if (!token) return;

  if (!confirm(`WARNING: Are you sure you want to PERMANENTLY delete the account "${username}"? All vault data (if any) will be destroyed. This cannot be undone!`)) {
    return;
  }

  try {
    const res = await fetch(`/api/admin/users/${userId}`, {
      method: 'DELETE',
      headers: { 'Authorization': `Bearer ${token}` }
    });
    const data = await res.json();
    if (res.ok) {
      showToast('Account deleted successfully', 'success');
      await loadAdminUsers();
    } else {
      showToast(data.error || 'Failed to delete account', 'error');
    }
  } catch (err) {
    console.error(err);
    showToast('Failed to connect to the server', 'error');
  }
}

// Load settings
async function loadAdminSettings() {
  const token = sessionStorage.getItem('adminToken');
  if (!token) return;

  try {
    const res = await fetch('/api/admin/settings', {
      headers: { 'Authorization': `Bearer ${token}` }
    });
    if (!res.ok) throw new Error('Failed to load settings');

    const data = await res.json();
    document.getElementById('admin-setting-registration').checked = data.allow_registration === 'true';
    document.getElementById('admin-setting-timeout').value = data.session_timeout || '30';
    document.getElementById('admin-setting-upload').value = data.max_upload_size || '3';
    document.getElementById('admin-setting-appname').value = data.app_name || 'Antigravity Vault';
    document.getElementById('admin-setting-apptheme').value = data.app_theme || 'zinc';
    document.getElementById('admin-setting-min-password').value = data.min_password_length || '8';
    document.getElementById('admin-setting-announcement-banner').value = data.announcement_banner || '';
    document.getElementById('admin-setting-announcement-type').value = data.announcement_type || 'none';

    // Load active sessions
    await loadActiveSessions();
  } catch (err) {
    console.error(err);
    showToast('Failed to load admin settings', 'error');
  }
}

// Save settings
async function saveAdminSettings() {
  const token = sessionStorage.getItem('adminToken');
  if (!token) return;

  const allowRegistration = document.getElementById('admin-setting-registration').checked;
  const sessionTimeout = parseInt(document.getElementById('admin-setting-timeout').value, 10);
  const maxUploadSize = parseInt(document.getElementById('admin-setting-upload').value, 10);
  const appName = document.getElementById('admin-setting-appname').value.trim();
  const appTheme = document.getElementById('admin-setting-apptheme').value;
  const minPasswordLength = parseInt(document.getElementById('admin-setting-min-password').value, 10);
  const announcementBanner = document.getElementById('admin-setting-announcement-banner').value.trim();
  const announcementType = document.getElementById('admin-setting-announcement-type').value;

  if (isNaN(sessionTimeout) || sessionTimeout < 1) {
    showToast('Session Timeout must be at least 1 minute', 'error');
    return;
  }
  if (isNaN(maxUploadSize) || maxUploadSize < 1) {
    showToast('Max Attachment Size must be at least 1 MB', 'error');
    return;
  }
  if (isNaN(minPasswordLength) || minPasswordLength < 4 || minPasswordLength > 64) {
    showToast('Min Master Password Length must be between 4 and 64 characters', 'error');
    return;
  }
  if (!appName) {
    showToast('App Display Name cannot be empty', 'error');
    return;
  }

  try {
    const res = await fetch('/api/admin/settings', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${token}`
      },
      body: JSON.stringify({ allowRegistration, sessionTimeout, maxUploadSize, appName, appTheme, minPasswordLength, announcementBanner, announcementType })
    });
    const data = await res.json();
    if (res.ok) {
      showToast('System configuration saved successfully!', 'success');
      // Apply styling updates instantly
      document.title = `${appName} | Admin Panel`;
      const titleLogo = document.querySelector('.logo span');
      if (titleLogo) titleLogo.textContent = appName + ' Admin';
      applyTheme(appTheme);
      applyAnnouncementBanner(announcementBanner, announcementType);
    } else {
      showToast(data.error || 'Failed to save settings', 'error');
    }
  } catch (err) {
    console.error(err);
    showToast('Failed to connect to the server', 'error');
  }
}

// Create additional administrator account
async function handleCreateAdmin(e) {
  e.preventDefault();
  const token = sessionStorage.getItem('adminToken');
  if (!token) return;

  const username = document.getElementById('new-admin-username').value.trim();
  const password = document.getElementById('new-admin-password').value;

  if (username.length < 3) {
    showToast('Username must be at least 3 characters', 'error');
    return;
  }
  if (password.length < 8) {
    showToast('Password must be at least 8 characters', 'error');
    return;
  }

  try {
    const res = await fetch('/api/admin/create-admin', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${token}`
      },
      body: JSON.stringify({ username, password })
    });
    const data = await res.json();
    if (res.ok) {
      showToast(`Admin account "${username}" created successfully!`, 'success');
      document.getElementById('admin-create-form').reset();
      // Reload users if on that tab
      await loadAdminUsers();
    } else {
      showToast(data.error || 'Failed to create admin', 'error');
    }
  } catch (err) {
    console.error(err);
    showToast('Failed to connect to the server', 'error');
  }
}

// View user vault items metadata modal
async function viewUserVault(userId, username) {
  const token = sessionStorage.getItem('adminToken');
  if (!token) return;

  activeViewUserId = userId;
  document.getElementById('admin-modal-username').textContent = username;

  const modal = document.getElementById('admin-user-modal');
  const tbody = document.getElementById('admin-user-items-body');
  tbody.innerHTML = '<tr><td colspan="5" style="text-align:center; padding: 20px;">Loading items...</td></tr>';
  modal.style.display = 'flex';

  try {
    const res = await fetch(`/api/admin/users/${userId}/items`, {
      headers: { 'Authorization': `Bearer ${token}` }
    });
    if (!res.ok) throw new Error('Failed to load items');

    const items = await res.json();
    renderUserItemsTable(items);
  } catch (err) {
    console.error(err);
    tbody.innerHTML = '<tr><td colspan="5" style="text-align:center; padding: 20px; color: var(--danger);">Failed to load user items.</td></tr>';
  }
}

function renderUserItemsTable(items) {
  const tbody = document.getElementById('admin-user-items-body');
  if (!tbody) return;
  tbody.innerHTML = '';

  if (items.length === 0) {
    tbody.innerHTML = `
      <tr>
        <td colspan="5" style="text-align: center; padding: 20px; color: var(--text-muted);">
          This vault is empty.
        </td>
      </tr>
    `;
    return;
  }

  items.forEach(item => {
    const tr = document.createElement('tr');
    tr.style.borderBottom = '1px solid var(--border-glass)';

    const dateStr = new Date(item.last_modified).toLocaleDateString(undefined, {
      year: 'numeric',
      month: 'short',
      day: 'numeric'
    });

    const typeIcons = {
      login: 'Login',
      card: 'Card',
      note: 'Note',
      identity: 'Identity'
    };
    const typeLabel = typeIcons[item.type] || item.type;

    const decoyCell = item.is_decoy === 1
      ? `<span style="color: var(--warning);">Decoy</span>`
      : `<span style="color: var(--text-muted);">Primary</span>`;

    const representation = item.name.length > 25
      ? `${item.name.substring(0, 10)}...${item.name.substring(item.name.length - 10)}`
      : item.name;

    tr.innerHTML = `
      <td style="padding: 8px 10px; font-weight: 500;">${typeLabel}</td>
      <td style="padding: 8px 10px; font-family: monospace; font-size: 0.75rem; color: var(--text-secondary);" title="${escapeHTML(item.name)}">
        ${escapeHTML(representation)}
      </td>
      <td style="padding: 8px 10px; color: var(--text-secondary);">${dateStr}</td>
      <td style="padding: 8px 10px;">${decoyCell}</td>
      <td style="padding: 8px 10px; text-align: right;">
        <button class="btn btn-danger btn-icon-only" onclick="deleteUserItem('${item.id}')" title="Delete Item permanently" style="padding: 4px 6px;">
          <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="3 6 5 6 21 6"></polyline><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"></path></svg>
        </button>
      </td>
    `;
    tbody.appendChild(tr);
  });
}

function closeAdminUserModal() {
  document.getElementById('admin-user-modal').style.display = 'none';
  activeViewUserId = null;
}

// Delete specific item in user vault
async function deleteUserItem(itemId) {
  const token = sessionStorage.getItem('adminToken');
  if (!token) return;

  if (!confirm('Are you sure you want to delete this specific vault item? This action is irreversible!')) {
    return;
  }

  try {
    const res = await fetch(`/api/admin/items/${itemId}`, {
      method: 'DELETE',
      headers: { 'Authorization': `Bearer ${token}` }
    });
    if (res.ok) {
      showToast('Vault item deleted successfully', 'success');
      if (activeViewUserId) {
        const username = document.getElementById('admin-modal-username').textContent;
        await viewUserVault(activeViewUserId, username);
      }
      await loadAdminStats();
    } else {
      const data = await res.json();
      showToast(data.error || 'Failed to delete item', 'error');
    }
  } catch (err) {
    console.error(err);
    showToast('Failed to connect to the server', 'error');
  }
}

// Utility formatting functions
function formatBytes(bytes, decimals = 2) {
  if (!bytes || bytes === 0) return '0 Bytes';
  const k = 1024;
  const dm = decimals < 0 ? 0 : decimals;
  const sizes = ['Bytes', 'KB', 'MB', 'GB', 'TB'];
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  return parseFloat((bytes / Math.pow(k, i)).toFixed(dm)) + ' ' + sizes[i];
}

function escapeHTML(str) {
  if (!str) return '';
  return str.replace(/[&<>'"]/g, 
    tag => ({
      '&': '&amp;',
      '<': '&lt;',
      '>': '&gt;',
      "'": '&#39;',
      '"': '&quot;'
    }[tag] || tag)
  );
}

function escapeJSString(str) {
  if (!str) return '';
  return str.replace(/\\/g, '\\\\').replace(/'/g, "\\'").replace(/"/g, '\\"').replace(/\n/g, '\\n').replace(/\r/g, '\\r');
}

// ==========================================================================
// Branding Customization & Maintenance Helpers
// ==========================================================================

async function loadSystemConfig() {
  try {
    const res = await fetch('/api/system/info');
    if (!res.ok) return;
    const data = await res.json();
    
    // Apply name
    document.title = `${data.appName} | Admin Panel`;
    const titleLogo = document.querySelector('.logo span');
    if (titleLogo) titleLogo.textContent = data.appName + ' Admin';

    // Apply name to sign-in and setup screen headers
    const adminLogoSpans = document.querySelectorAll('.admin-logo span');
    adminLogoSpans.forEach(span => {
      if (span.textContent.toLowerCase().includes('sign in') || span.textContent.toLowerCase().includes('login')) {
        span.textContent = `${data.appName} Admin`;
      } else if (span.textContent.toLowerCase().includes('setup')) {
        span.textContent = `Setup ${data.appName}`;
      }
    });

    // Apply theme
    applyTheme(data.appTheme);

    // Apply announcement
    applyAnnouncementBanner(data.announcementBanner, data.announcementType);
  } catch (e) {
    console.error('Failed to load system config:', e);
  }
}

function applyAnnouncementBanner(text, type) {
  const banner = document.getElementById('announcement-banner');
  if (!banner) return;
  if (!text || type === 'none') {
    banner.style.display = 'none';
    banner.textContent = '';
  } else {
    banner.className = `announcement-banner ${type}`;
    banner.textContent = text;
    banner.style.display = 'flex';
  }
}

function applyTheme(theme) {
  const root = document.documentElement;
  
  // Theme definitions with accent colors and 3 distinct ambient glow colors
  const themes = {
    zinc: {
      primary: '#4f46e5', // indigo
      hover: '#4338ca',
      glow1: 'rgba(6, 182, 212, 0.15)',  // cyan
      glow2: 'rgba(79, 70, 229, 0.15)',  // indigo
      glow3: 'rgba(217, 70, 239, 0.12)'  // magenta
    },
    emerald: {
      primary: '#10b981', // forest green
      hover: '#059669',
      glow1: 'rgba(16, 185, 129, 0.15)', // emerald
      glow2: 'rgba(5, 150, 105, 0.12)',  // forest green
      glow3: 'rgba(52, 211, 153, 0.1)'   // mint green
    },
    cyberpunk: {
      primary: '#ff007f', // neon magenta
      hover: '#e60072',
      glow1: 'rgba(255, 0, 127, 0.15)',  // neon magenta
      glow2: 'rgba(0, 240, 255, 0.15)',  // neon cyan
      glow3: 'rgba(148, 0, 211, 0.15)'   // neon purple
    },
    rose: {
      primary: '#f43f5e', // rose
      hover: '#e11d48',
      glow1: 'rgba(244, 63, 94, 0.15)',  // rose pink
      glow2: 'rgba(251, 146, 60, 0.12)',  // warm copper/orange
      glow3: 'rgba(236, 72, 153, 0.12)'  // pink
    },
    sunset: {
      primary: '#f97316', // orange
      hover: '#ea580c',
      glow1: 'rgba(249, 115, 22, 0.15)',  // orange
      glow2: 'rgba(239, 68, 68, 0.12)',   // red
      glow3: 'rgba(234, 179, 8, 0.12)'    // yellow
    },
    nordic: {
      primary: '#0ea5e9', // sky blue
      hover: '#0284c7',
      glow1: 'rgba(14, 165, 233, 0.15)',  // sky blue
      glow2: 'rgba(6, 182, 212, 0.12)',   // cyan
      glow3: 'rgba(59, 130, 246, 0.12)'   // royal blue
    },
    dracula: {
      primary: '#bd93f9', // violet
      hover: '#a476ed',
      glow1: 'rgba(189, 147, 249, 0.15)', // purple
      glow2: 'rgba(255, 121, 198, 0.12)', // pink
      glow3: 'rgba(80, 250, 123, 0.1)'    // neon green
    },
    midnight: {
      primary: '#2563eb', // sapphire
      hover: '#1d4ed8',
      glow1: 'rgba(37, 99, 235, 0.15)',   // sapphire
      glow2: 'rgba(30, 58, 138, 0.15)',   // deep navy
      glow3: 'rgba(124, 58, 237, 0.12)'   // violet
    }
  };

  // Add aliases for legacy themes
  themes.crimson = themes.rose;
  themes.amber = themes.sunset;
  themes.slate = themes.nordic;

  const val = themes[theme] || themes.zinc;
  root.style.setProperty('--primary', val.primary);
  root.style.setProperty('--primary-hover', val.hover);
  root.style.setProperty('--glow-1', val.glow1);
  root.style.setProperty('--glow-2', val.glow2);
  root.style.setProperty('--glow-3', val.glow3);
}

// Download passwords.db backup
async function downloadDatabaseBackup() {
  const token = sessionStorage.getItem('adminToken');
  if (!token) return;

  try {
    const res = await fetch('/api/admin/maintenance/backup', {
      headers: { 'Authorization': `Bearer ${token}` }
    });
    if (!res.ok) throw new Error('Download failed');
    
    const blob = await res.blob();
    const url = window.URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'passwords_backup.db';
    document.body.appendChild(a);
    a.click();
    a.remove();
    window.URL.revokeObjectURL(url);
    showToast('Database backup downloaded successfully', 'success');
  } catch (err) {
    console.error(err);
    showToast('Failed to download database backup', 'error');
  }
}

// Purge decoy items
async function purgeDecoyItems() {
  const token = sessionStorage.getItem('adminToken');
  if (!token) return;

  if (!confirm('DANGER: This will delete ALL decoy vault items from the database permanently! Are you sure?')) {
    return;
  }

  try {
    const res = await fetch('/api/admin/maintenance/purge-decoys', {
      method: 'POST',
      headers: { 'Authorization': `Bearer ${token}` }
    });
    const data = await res.json();
    if (res.ok) {
      showToast(`${data.message} (${data.changes} items deleted)`, 'success');
      await loadAdminStats();
    } else {
      showToast(data.error || 'Failed to purge decoys', 'error');
    }
  } catch (err) {
    console.error(err);
    showToast('Network error during maintenance action', 'error');
  }
}

// Sessions registry
async function loadActiveSessions() {
  const token = sessionStorage.getItem('adminToken');
  if (!token) return;

  try {
    const res = await fetch('/api/admin/sessions', {
      headers: { 'Authorization': `Bearer ${token}` }
    });
    if (!res.ok) throw new Error('Failed to load active sessions');
    const sessions = await res.json();
    renderSessionsTable(sessions);
  } catch (err) {
    console.error(err);
    showToast('Failed to retrieve active sessions registry', 'error');
  }
}

function renderSessionsTable(sessionsList) {
  const tbody = document.getElementById('admin-sessions-table-body');
  if (!tbody) return;
  tbody.innerHTML = '';

  if (sessionsList.length === 0) {
    tbody.innerHTML = '<tr><td colspan="5" style="text-align:center; padding:15px; color:var(--text-muted);">No active sessions</td></tr>';
    return;
  }

  const currentToken = sessionStorage.getItem('adminToken');

  sessionsList.forEach(session => {
    const tr = document.createElement('tr');
    tr.style.borderBottom = '1px solid var(--border-glass)';
    
    const isCurrent = session.token === currentToken;
    const expiresDate = new Date(session.expiresAt).toLocaleTimeString() + ' ' + new Date(session.expiresAt).toLocaleDateString();
    
    const roleBadge = session.isAdmin 
      ? '<span class="role-badge admin">Admin Session</span>'
      : '<span class="role-badge user">User Vault</span>';

    const revokeBtn = isCurrent
      ? '<span style="font-size:0.8rem; color:var(--text-muted); padding:4px;">Current Session</span>'
      : `<button class="btn btn-danger" style="padding:2px 8px; font-size:0.75rem;" onclick="revokeSession('${session.token}')">Revoke</button>`;

    tr.innerHTML = `
      <td style="padding: 10px 12px; font-family: monospace; color:var(--text-secondary);">${session.tokenSummary}</td>
      <td style="padding: 10px 12px; font-weight: 500;">${escapeHTML(session.username)}</td>
      <td style="padding: 10px 12px; color:var(--text-secondary);">${expiresDate}</td>
      <td style="padding: 10px 12px;">${roleBadge}</td>
      <td style="padding: 10px 12px; text-align: right;">${revokeBtn}</td>
    `;
    tbody.appendChild(tr);
  });
}

async function revokeSession(sessionToken) {
  const token = sessionStorage.getItem('adminToken');
  if (!token) return;

  if (!confirm('Are you sure you want to force log out this session? The user will be disconnected immediately.')) {
    return;
  }

  try {
    const res = await fetch(`/api/admin/sessions/${sessionToken}`, {
      method: 'DELETE',
      headers: { 'Authorization': `Bearer ${token}` }
    });
    if (res.ok) {
      showToast('Session revoked successfully', 'success');
      await loadActiveSessions();
    } else {
      const data = await res.json();
      showToast(data.error || 'Failed to revoke session', 'error');
    }
  } catch (err) {
    console.error(err);
    showToast('Failed to connect to the server', 'error');
  }
}

// Toggle user suspension
async function toggleUserSuspension(userId, suspend, username) {
  const token = sessionStorage.getItem('adminToken');
  if (!token) return;

  const action = suspend ? 'suspend' : 'unsuspend';
  if (!confirm(`Are you sure you want to ${action} user "${username}"?`)) {
    return;
  }

  try {
    const res = await fetch(`/api/admin/users/${userId}/toggle-suspend`, {
      method: 'PUT',
      headers: { 'Authorization': `Bearer ${token}` }
    });
    const data = await res.json();
    if (res.ok) {
      showToast(data.message || `User account status updated.`, 'success');
      await loadAdminUsers();
      await loadAdminStats();
    } else {
      showToast(data.error || 'Failed to update suspension status', 'error');
    }
  } catch (err) {
    console.error(err);
    showToast('Failed to connect to the server', 'error');
  }
}

// Seed mock decoy data
async function seedMockDecoyData() {
  const token = sessionStorage.getItem('adminToken');
  if (!token) return;

  if (!confirm('This will seed mock users and decoy passwords into the database for testing/decoy purposes. Proceed?')) {
    return;
  }

  try {
    const res = await fetch('/api/admin/maintenance/seed-decoys', {
      method: 'POST',
      headers: { 'Authorization': `Bearer ${token}` }
    });
    const data = await res.json();
    if (res.ok) {
      showToast(`${data.message} (${data.usersCreated} users, ${data.itemsCreated} items created)`, 'success');
      await loadAdminStats();
      if (document.getElementById('admin-view-users').classList.contains('active')) {
        await loadAdminUsers();
      }
    } else {
      showToast(data.error || 'Failed to seed decoy data', 'error');
    }
  } catch (err) {
    console.error(err);
    showToast('Network error during maintenance action', 'error');
  }
}

// Load Activity Logs
async function loadAdminLogs() {
  const token = sessionStorage.getItem('adminToken');
  if (!token) return;

  const tbody = document.getElementById('admin-logs-table-body');
  if (!tbody) return;
  tbody.innerHTML = '<tr><td colspan="3" style="text-align:center; padding:20px;">Loading audit logs...</td></tr>';

  try {
    const res = await fetch('/api/admin/logs', {
      headers: { 'Authorization': `Bearer ${token}` }
    });
    if (!res.ok) throw new Error('Failed to fetch logs');
    const logs = await res.json();
    renderLogsTable(logs);
  } catch (err) {
    console.error(err);
    tbody.innerHTML = '<tr><td colspan="3" style="text-align:center; padding:20px; color:var(--danger);">Failed to retrieve audit logs.</td></tr>';
  }
}

function renderLogsTable(logs) {
  const tbody = document.getElementById('admin-logs-table-body');
  if (!tbody) return;
  tbody.innerHTML = '';

  if (logs.length === 0) {
    tbody.innerHTML = '<tr><td colspan="3" style="text-align:center; padding:20px; color:var(--text-muted);">No activity logged yet.</td></tr>';
    return;
  }

  logs.forEach(log => {
    const tr = document.createElement('tr');
    tr.style.borderBottom = '1px solid var(--border-glass)';

    const timeStr = new Date(log.timestamp).toLocaleString();
    
    // Style badges based on event type
    let badgeClass = 'role-badge user';
    const action = log.action;
    if (action.includes('LOGIN') || action.includes('UPDATE') || action.includes('SEED')) {
      badgeClass = 'role-badge admin';
    } else if (action.includes('SUSPEND') || action.includes('DELETE') || action.includes('REVOKE') || action.includes('CLEAR')) {
      badgeClass = 'role-badge danger';
    } else if (action.includes('UNSUSPEND') || action.includes('PURGE')) {
      badgeClass = 'badge-enabled';
    }

    tr.innerHTML = `
      <td style="padding: 10px 12px; color: var(--text-secondary);">${timeStr}</td>
      <td style="padding: 10px 12px;"><span class="${badgeClass}" style="font-size:0.7rem; padding: 2px 6px;">${log.action}</span></td>
      <td style="padding: 10px 12px; color: var(--text-primary); font-weight: 550;">${escapeHTML(log.details)}</td>
    `;
    tbody.appendChild(tr);
  });
}

// Clear Activity Logs
async function clearAdminLogs() {
  const token = sessionStorage.getItem('adminToken');
  if (!token) return;

  if (!confirm('DANGER: Are you sure you want to clear all administrator activity audit logs? This cannot be undone!')) {
    return;
  }

  try {
    const res = await fetch('/api/admin/logs', {
      method: 'DELETE',
      headers: { 'Authorization': `Bearer ${token}` }
    });
    if (res.ok) {
      showToast('Activity logs cleared successfully', 'success');
      await loadAdminLogs();
    } else {
      const data = await res.json();
      showToast(data.error || 'Failed to clear logs', 'error');
    }
  } catch (err) {
    console.error(err);
    showToast('Failed to connect to the server', 'error');
  }
}

