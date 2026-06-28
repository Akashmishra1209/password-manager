import { 
  deriveKeys, 
  encryptText, 
  decryptText, 
  setSessionKeys, 
  getSessionKeys, 
  clearSessionKeys, 
  generatePassword,
  generateTOTP,
  exportKeyToBase64,
  importKeyFromBase64
} from './crypto-helper.js';

// Application State
let vaultItems = [];
let activeCategory = 'all';
let searchFilter = '';
let autoLockTimer = null;
let autoLockMinutes = 30;
let currentlyAttachedFile = null; // Holds { name, type, size, data (base64), isEncrypted }
let customFolders = new Set();
let minPasswordLength = 8;

// Setup global handlers so inline HTML onclick works (since ES modules don't pollute global scope)
window.switchAuthTab = switchAuthTab;
window.handleLogin = handleLogin;
window.handleRegister = handleRegister;
window.selectCategory = selectCategory;
window.showGeneratorPanel = showGeneratorPanel;
window.showAuditPanel = showAuditPanel;
window.showSettingsPanel = showSettingsPanel;
window.lockVault = lockVault;
window.logout = logout;
window.openDrawerForNew = openDrawerForNew;
window.closeDrawer = closeDrawer;
window.adjustDrawerFields = adjustDrawerFields;
window.toggleFieldVisibility = toggleFieldVisibility;
window.generatePasswordForField = generatePasswordForField;
window.saveItem = saveItem;
window.confirmDeleteItem = confirmDeleteItem;
window.runGenerator = runGenerator;
window.updateGenLength = updateGenLength;
window.copyPasswordFromGen = copyPasswordFromGen;
window.copyToClipboard = copyToClipboard;
window.exportCSV = exportCSV;
window.importCSV = importCSV;
window.changeAutoLockSetting = changeAutoLockSetting;
window.loadItems = loadItems;
window.filterItems = filterItems;
window.renderItems = renderItems;
window.togglePasswordHistoryView = togglePasswordHistoryView;
window.addCustomFieldRow = addCustomFieldRow;
window.removeCustomFieldRow = removeCustomFieldRow;
window.handleCustomFieldTypeChange = handleCustomFieldTypeChange;
window.toggleCustomFieldVisibility = toggleCustomFieldVisibility;
window.handleFileSelected = handleFileSelected;
window.downloadAttachedFile = downloadAttachedFile;
window.removeAttachedFile = removeAttachedFile;
window.syncCustomSelect = syncCustomSelect;
window.setupDuress = setupDuress;
window.disableDuress = disableDuress;
window.promptCreateFolder = promptCreateFolder;
window.closeFolderModal = closeFolderModal;
window.submitCreateFolder = submitCreateFolder;
window.deleteFolder = deleteFolder;
window.renderSidebarFolders = renderSidebarFolders;
window.generateMaskedEmail = generateMaskedEmail;
window.copyTOTP = copyTOTP;
window.updateDrawerTOTP = updateDrawerTOTP;
window.copyDrawerTOTP = copyDrawerTOTP;

// One-Time Email Global Bindings
window.showTempEmailPanel = showTempEmailPanel;
window.createNewTempEmail = createNewTempEmail;
window.refreshTempInbox = refreshTempInbox;
window.copyTempEmailAddress = copyTempEmailAddress;
window.viewTempEmail = viewTempEmail;
window.closeEmailModal = closeEmailModal;
window.deleteTempEmail = deleteTempEmail;
window.deleteViewingEmail = deleteViewingEmail;
window.generateOneTimeEmailForField = generateOneTimeEmailForField;



// Initialize App
document.addEventListener('DOMContentLoaded', () => {
  setupEventListeners();
  initCustomSelects();
  loadSystemConfig();
  checkSession();
});

async function loadSystemConfig() {
  try {
    const res = await fetch('/api/system/info');
    if (!res.ok) return;
    const data = await res.json();
    
    // Apply app name
    document.title = `${data.appName} | Fast & Secure Password Manager`;
    
    // Update logo text on login page
    const loginLogoText = document.querySelector('#auth-screen .logo span');
    if (loginLogoText) loginLogoText.textContent = data.appName;
    
    // Update logo text on main page
    const vaultLogoText = document.querySelector('#vault-screen .logo span');
    if (vaultLogoText) vaultLogoText.textContent = data.appName;
    
    // Apply theme
    applyTheme(data.appTheme);

    // Apply announcement banner
    applyAnnouncementBanner(data.announcementBanner, data.announcementType);
    
    // Hide registration if disabled
    if (!data.allowRegistration) {
      const tabRegister = document.getElementById('tab-register');
      if (tabRegister) {
        tabRegister.style.display = 'none';
      }
    }
    
    // Apply password policy length
    if (data.minPasswordLength) {
      minPasswordLength = data.minPasswordLength;
      const pswdHint = document.querySelector('#register-form .field-hint');
      if (pswdHint) {
        pswdHint.textContent = `Make it long & secure (minimum ${data.minPasswordLength} characters). We cannot reset or recover this password.`;
      }
    }
  } catch (err) {
    console.error('Failed to load system config:', err);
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

// Event Listeners setup
function setupEventListeners() {
  // Setup global key listener for search focus (Cmd+K or /)
  document.addEventListener('keydown', (e) => {
    if ((e.key === '/' || (e.metaKey || e.ctrlKey) && e.key === 'k') && document.activeElement.tagName !== 'INPUT' && document.activeElement.tagName !== 'TEXTAREA') {
      e.preventDefault();
      const searchInput = document.getElementById('search-input');
      if (searchInput) searchInput.focus();
    }
  });

  // Reset inactivity timer on user events
  const activityEvents = ['mousedown', 'mousemove', 'keypress', 'scroll', 'touchstart'];
  activityEvents.forEach(evt => {
    document.addEventListener(evt, resetInactivityTimer, true);
  });
}

// Check session on page load
async function checkSession() {
  const token = localStorage.getItem('token');
  const cachedUsername = localStorage.getItem('username');
  const expiresAt = localStorage.getItem('expiresAt');
  const isDecoy = localStorage.getItem('isDecoy');
  const authKey = localStorage.getItem('authKey');
  const encKeyBase64 = localStorage.getItem('encKeyBase64');

  if (token && cachedUsername && expiresAt && Date.now() < parseInt(expiresAt, 10) && encKeyBase64 && authKey) {
    try {
      toggleCryptoOverlay(true, 'Restoring Session...', 'Decrypting and reloading your secure vault keys from local storage...');
      const encKey = await importKeyFromBase64(encKeyBase64);
      setSessionKeys(cachedUsername, encKey, authKey);
      
      sessionStorage.setItem('token', token);
      sessionStorage.setItem('username', cachedUsername);
      sessionStorage.setItem('isDecoy', isDecoy);
      
      setupProfileUI(cachedUsername);
      await loadItems();
      toggleCryptoOverlay(false);
      showScreen('vault-screen');
      resetInactivityTimer();
    } catch (err) {
      console.error('Failed to restore session:', err);
      toggleCryptoOverlay(false);
      lockVault();
    }
  } else {
    lockVault();
  }
}

// Switch between Login and Register tabs
function switchAuthTab(tab) {
  const tabLogin = document.getElementById('tab-login');
  const tabRegister = document.getElementById('tab-register');
  const formLogin = document.getElementById('login-form');
  const formRegister = document.getElementById('register-form');

  if (tab === 'login') {
    tabLogin.classList.add('active');
    tabRegister.classList.remove('active');
    formLogin.classList.add('active');
    formRegister.classList.remove('active');
  } else {
    tabLogin.classList.remove('active');
    tabRegister.classList.add('active');
    formLogin.classList.remove('active');
    formRegister.classList.add('active');
  }
}

// Global UI Screen switcher
function showScreen(screenId) {
  document.querySelectorAll('.screen').forEach(s => {
    s.classList.remove('active');
    s.style.display = 'none';
  });
  const target = document.getElementById(screenId);
  target.style.display = 'flex';
  target.classList.add('active');
}

// Show/Hide Crypto Loading Overlay (PBKDF2 has CPU latency)
function toggleCryptoOverlay(show, title = 'Processing...', text = '') {
  const overlay = document.getElementById('crypto-overlay');
  const titleEl = document.getElementById('crypto-overlay-title');
  const textEl = document.getElementById('crypto-overlay-text');

  if (show) {
    titleEl.textContent = title;
    textEl.textContent = text;
    overlay.classList.add('active');
  } else {
    overlay.classList.remove('active');
  }
}

// Register user
async function handleRegister(e) {
  e.preventDefault();
  const username = document.getElementById('register-username').value.trim();
  const password = document.getElementById('register-password').value;
  const passwordConfirm = document.getElementById('register-password-confirm').value;

  if (password !== passwordConfirm) {
    showToast('Passwords do not match', 'error');
    return;
  }

  if (password.length < minPasswordLength) {
    showToast(`Master password must be at least ${minPasswordLength} characters long`, 'error');
    return;
  }

  toggleCryptoOverlay(
    true, 
    'Creating Cryptographic Vault...', 
    'Generating unique user salts and deriving your master keys in the browser using PBKDF2 (100k rounds) & HKDF...'
  );

  // PBKDF2 run in microtask delay to let overlay render first
  setTimeout(async () => {
    try {
      // 1. Generate client-side salt
      const saltBuffer = window.crypto.getRandomValues(new Uint8Array(16));
      const saltHex = Array.from(saltBuffer).map(b => b.toString(16).padStart(2, '0')).join('');

      // 2. Derive Auth & Encryption Keys
      const { encKey, authKey } = await deriveKeys(password, username, saltHex);

      // 3. Register with server (sends username, salt, and Auth Key)
      const response = await fetch('/api/auth/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username, salt: saltHex, authKey })
      });

      const data = await response.json();
      toggleCryptoOverlay(false);

      if (response.ok) {
        showToast('Vault created successfully! Unlocking...', 'success');
        // Automatically login
        setSessionKeys(username, encKey, authKey);
        await loginWithAuthKey(username, authKey);
      } else {
        showToast(data.error || 'Registration failed', 'error');
      }
    } catch (err) {
      console.error(err);
      toggleCryptoOverlay(false);
      showToast('Key derivation or registration failed.', 'error');
    }
  }, 100);
}

// Login user
async function handleLogin(e) {
  e.preventDefault();
  const username = document.getElementById('login-username').value.trim();
  const password = document.getElementById('login-password').value;

  toggleCryptoOverlay(
    true, 
    'Decrypting Secure Vault...', 
    'Retrieving vault salt and deriving cryptographic keys in memory using Web Crypto AES-GCM-256...'
  );

  setTimeout(async () => {
    try {
      // 1. Fetch salt for user from server
      const saltRes = await fetch(`/api/auth/salt?username=${encodeURIComponent(username)}`);
      if (!saltRes.ok) {
        throw new Error('Could not retrieve vault parameter');
      }
      const { salt } = await saltRes.json();

      // 2. Derive Keys client-side using the retrieved salt
      const { encKey, authKey } = await deriveKeys(password, username, salt);

      // 3. Login using the Auth Key
      await loginWithAuthKey(username, authKey, encKey);
    } catch (err) {
      console.error(err);
      toggleCryptoOverlay(false);
      showToast('Invalid username or master password.', 'error');
    }
  }, 100);
}

// Complete the login sequence on the server
async function loginWithAuthKey(username, authKey, encKey) {
  try {
    const response = await fetch('/api/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username, authKey })
    });

    const data = await response.json();
    toggleCryptoOverlay(false);

    if (response.ok) {
      // Store session token securely
      sessionStorage.setItem('token', data.token);
      sessionStorage.setItem('username', data.username);
      sessionStorage.setItem('isDecoy', data.isDecoy ? 'true' : 'false');
      
      // Store CryptoKey in-memory
      setSessionKeys(data.username, encKey, authKey);

      // Persist login state to localStorage for 1 day (24 hours)
      try {
        const encKeyBase64 = await exportKeyToBase64(encKey);
        const expiresAt = Date.now() + 24 * 60 * 60 * 1000;
        localStorage.setItem('token', data.token);
        localStorage.setItem('username', data.username);
        localStorage.setItem('isDecoy', data.isDecoy ? 'true' : 'false');
        localStorage.setItem('authKey', authKey);
        localStorage.setItem('encKeyBase64', encKeyBase64);
        localStorage.setItem('expiresAt', String(expiresAt));
      } catch (keyErr) {
        console.error('Failed to persist keys to localStorage:', keyErr);
      }
      
      // Setup UI profile details
      setupProfileUI(data.username);
      

      
      // Load and decrypt vault items
      await loadItems();
      
      // Switch screen
      showScreen('vault-screen');
      showToast('Welcome back, Vault unlocked!', 'success');
      
      // Start inactivity timer
      resetInactivityTimer();
    } else {
      showToast(data.error || 'Authentication failed', 'error');
    }
  } catch (err) {
    console.error(err);
    toggleCryptoOverlay(false);
    showToast('Failed to connect to the authentication server.', 'error');
  }
}

// Set up UI elements for user profile
function setupProfileUI(username) {
  document.getElementById('user-display-name').textContent = username;
  const initials = username.substring(0, 2).toUpperCase();
  document.getElementById('user-avatar-initials').textContent = initials;
}

// Log out user
async function logout() {
  const token = sessionStorage.getItem('token');
  if (token) {
    try {
      await fetch('/api/auth/logout', {
        method: 'POST',
        headers: { 'Authorization': `Bearer ${token}` }
      });
    } catch (err) {
      console.warn('Logout request failed', err);
    }
  }
  lockVault();
}

// Lock vault (Clears all cryptography keys from memory instantly)
function lockVault() {
  clearSessionKeys();
  sessionStorage.removeItem('token');
  sessionStorage.removeItem('username');
  sessionStorage.removeItem('isDecoy');

  // Clear 1-day localStorage persistent keys
  localStorage.removeItem('token');
  localStorage.removeItem('username');
  localStorage.removeItem('isDecoy');
  localStorage.removeItem('authKey');
  localStorage.removeItem('encKeyBase64');
  localStorage.removeItem('expiresAt');

  vaultItems = [];
  customFolders.clear();
  
  // Stop temporary email polling
  stopInboxPolling();
  
  if (autoLockTimer) {
    clearTimeout(autoLockTimer);
  }

  // Clear UI forms
  document.getElementById('login-form').reset();
  document.getElementById('register-form').reset();
  
  showScreen('auth-screen');
  showToast('Vault locked. Session cleared.', 'info');
}

// Fetch encrypted items, decrypt in-memory, and trigger render
async function loadItems() {
  const token = sessionStorage.getItem('token');
  const { cryptoKey } = getSessionKeys();
  
  if (!token || !cryptoKey) {
    lockVault();
    return;
  }

  const syncIcon = document.getElementById('sync-icon');
  if (syncIcon) syncIcon.style.animation = 'spin 1s linear infinite';

  try {
    const response = await fetch('/api/items', {
      headers: { 'Authorization': `Bearer ${token}` }
    });

    if (!response.ok) {
      throw new Error('Failed to fetch items');
    }

    const encryptedItems = await response.json();
    vaultItems = [];

    // Decrypt items in parallel
    const decryptPromises = encryptedItems.map(async (item) => {
      try {
        const decrypted = {
          id: item.id,
          type: item.type,
          favorite: item.favorite === 1,
          last_modified: item.last_modified,
          created_at: item.created_at,
          // New file metadata columns
          fileName: item.file_name ? await decryptText(item.file_name, cryptoKey) : '',
          fileType: item.file_type ? await decryptText(item.file_type, cryptoKey) : '',
          fileData: item.file_data || '',
          fileSize: item.file_data ? Math.round(((item.file_data.length || 0) * 3) / 4) : 0,
          // New password history column
          passwordHistory: item.password_history ? JSON.parse(await decryptText(item.password_history, cryptoKey)) : [],
          customFields: []
        };

        // Decrypt text fields
        decrypted.name = await decryptText(item.name, cryptoKey);
        decrypted.folder = item.folder ? await decryptText(item.folder, cryptoKey) : '';
        decrypted.notes = item.notes ? await decryptText(item.notes, cryptoKey) : '';

        // Decrypt item-specific credentials or details
        if (item.type === 'login') {
          decrypted.username = item.username ? await decryptText(item.username, cryptoKey) : '';
          decrypted.password = item.password ? await decryptText(item.password, cryptoKey) : '';
          decrypted.url = item.url ? await decryptText(item.url, cryptoKey) : '';
          
          if (item.fields) {
            const extraFields = JSON.parse(await decryptText(item.fields, cryptoKey));
            decrypted.customFields = extraFields.customFields || [];
            decrypted.totp = extraFields.totp || '';
          }
        } else if (item.type === 'card') {
          decrypted.cardholder = item.username ? await decryptText(item.username, cryptoKey) : '';
          decrypted.cardNumber = item.password ? await decryptText(item.password, cryptoKey) : '';
          decrypted.expiration = item.url ? await decryptText(item.url, cryptoKey) : '';
          
          if (item.fields) {
            const extraFields = JSON.parse(await decryptText(item.fields, cryptoKey));
            decrypted.cvv = extraFields.cvv || '';
            decrypted.customFields = extraFields.customFields || [];
          } else {
            decrypted.cvv = '';
          }
        } else if (item.type === 'identity') {
          if (item.fields) {
            const extraFields = JSON.parse(await decryptText(item.fields, cryptoKey));
            decrypted.firstName = extraFields.firstName || '';
            decrypted.lastName = extraFields.lastName || '';
            decrypted.phone = extraFields.phone || '';
            decrypted.address = extraFields.address || '';
            decrypted.customFields = extraFields.customFields || [];
          } else {
            decrypted.firstName = '';
            decrypted.lastName = '';
            decrypted.phone = '';
            decrypted.address = '';
          }
        } else if (item.type === 'note') {
          if (item.fields) {
            const extraFields = JSON.parse(await decryptText(item.fields, cryptoKey));
            decrypted.customFields = extraFields.customFields || [];
          }
        }

        return decrypted;
      } catch (err) {
        console.error('Failed to decrypt item ID:', item.id, err);
        return null; // Return null if decryption fails
      }
    });

    const decryptedResults = await Promise.all(decryptPromises);
    vaultItems = decryptedResults.filter(item => item !== null);

    // Update Counts & Run Security Audit
    updateMenuCounts();
    runSecurityAudit();
    renderItems();
    populateFolderSuggestions();
    
  } catch (err) {
    console.error(err);
    showToast('Failed to load vault items.', 'error');
  } finally {
    if (syncIcon) syncIcon.style.animation = 'none';
  }
}

// Render decrypted items on the UI
function renderItems() {
  const container = document.getElementById('items-container');
  const emptyState = document.getElementById('empty-state');
  const sortVal = document.getElementById('sort-select').value;
  
  container.innerHTML = '';

  // 1. Filter items based on active category & search query
  let filtered = vaultItems.filter(item => {
    // Category or Folder check
    if (activeCategory === 'favorites') {
      if (!item.favorite) return false;
    } else if (activeCategory.startsWith('folder:')) {
      const folderName = activeCategory.substring(7);
      if (item.folder !== folderName) return false;
    } else if (activeCategory !== 'all') {
      if (item.type !== activeCategory) return false;
    }

    // Search query check (search through decrypted Title, Username, URL, Notes)
    if (searchFilter) {
      const q = searchFilter.toLowerCase();
      const matchName = item.name.toLowerCase().includes(q);
      const matchFolder = item.folder && item.folder.toLowerCase().includes(q);
      const matchNotes = item.notes && item.notes.toLowerCase().includes(q);
      
      let matchUser = false;
      let matchUrl = false;
      if (item.type === 'login') {
        matchUser = item.username && item.username.toLowerCase().includes(q);
        matchUrl = item.url && item.url.toLowerCase().includes(q);
      } else if (item.type === 'card') {
        matchUser = item.cardholder && item.cardholder.toLowerCase().includes(q);
      }

      return matchName || matchFolder || matchNotes || matchUser || matchUrl;
    }

    return true;
  });

  // 2. Sort items
  filtered.sort((a, b) => {
    if (sortVal === 'name-asc') {
      return a.name.localeCompare(b.name);
    } else if (sortVal === 'name-desc') {
      return b.name.localeCompare(a.name);
    } else if (sortVal === 'recent') {
      return new Date(b.last_modified) - new Date(a.last_modified);
    }
    return 0;
  });

  // Show Empty State if no items
  if (filtered.length === 0) {
    container.style.display = 'none';
    emptyState.style.display = 'flex';
  } else {
    container.style.display = 'grid';
    emptyState.style.display = 'none';

    filtered.forEach(item => {
      const card = document.createElement('div');
      card.className = `vault-item-card ${item.favorite ? 'is-favorite' : ''}`;
      card.setAttribute('data-type', item.type);
      card.onclick = () => openDrawerForEdit(item.id);

      // Find subtitle / primary detail based on type
      let subtitle = '';
      let iconSvg = '';

      if (item.type === 'login') {
        subtitle = item.username || 'No Username';
        iconSvg = `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M15 3h4a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-4"></path><polyline points="10 17 15 12 10 7"></polyline><line x1="15" y1="12" x2="3" y2="12"></line></svg>`;
      } else if (item.type === 'card') {
        subtitle = item.cardNumber ? `•••• •••• •••• ${item.cardNumber.replace(/\s/g, '').slice(-4)}` : 'Card Details';
        iconSvg = `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="1" y="4" width="22" height="16" rx="2" ry="2"></rect><line x1="1" y1="10" x2="23" y2="10"></line></svg>`;
      } else if (item.type === 'note') {
        subtitle = item.notes ? (item.notes.substring(0, 30) + (item.notes.length > 30 ? '...' : '')) : 'Empty Note';
        iconSvg = `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"></path><polyline points="14 2 14 8 20 8"></polyline></svg>`;
      } else if (item.type === 'identity') {
        subtitle = (item.firstName || item.lastName) ? `${item.firstName} ${item.lastName}`.trim() : 'Identity Details';
        iconSvg = `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"></path><circle cx="12" cy="7" r="4"></circle></svg>`;
      }

      const formattedDate = new Date(item.last_modified).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });

      card.innerHTML = `
        <div class="fav-star">
          <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor" stroke="none"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"></polygon></svg>
        </div>
        <div class="item-top">
          <div class="item-badge-icon">${iconSvg}</div>
          <div class="item-details">
            <h4 class="item-title">${escapeHTML(item.name)}</h4>
            <p class="item-subtitle">${escapeHTML(subtitle)}</p>
            ${item.type === 'login' && item.totp ? `
              <div class="totp-badge" onclick="event.stopPropagation(); copyTOTP('${escapeJSString(item.totp)}', '${item.id}')" title="Click to copy 2FA Code">
                <div class="totp-icon">
                  <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><circle cx="12" cy="12" r="10"></circle><polyline points="12 6 12 12 16 14"></polyline></svg>
                </div>
                <span class="totp-code-val" id="totp-val-${item.id}" data-item-id="${item.id}">------</span>
                <span class="totp-timer" id="totp-timer-${item.id}">30s</span>
              </div>
            ` : ''}
          </div>
        </div>
        <div class="item-bottom">
          <span class="item-meta">${escapeHTML(item.folder || 'Vault')} • ${formattedDate}</span>
          <div class="item-actions">
            ${item.type === 'login' && item.password ? `
              <button onclick="event.stopPropagation(); copyToClipboard('${escapeJSString(item.password)}', 'Password')" class="icon-btn" title="Copy Password">
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="9" y="9" width="13" height="13" rx="2" ry="2"></rect><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"></path></svg>
              </button>
            ` : ''}
            ${item.type === 'card' && item.cardNumber ? `
              <button onclick="event.stopPropagation(); copyToClipboard('${escapeJSString(item.cardNumber)}', 'Card Number')" class="icon-btn" title="Copy Card Number">
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="9" y="9" width="13" height="13" rx="2" ry="2"></rect><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"></path></svg>
              </button>
            ` : ''}
          </div>
        </div>
      `;
      container.appendChild(card);
    });
  }
}

// Update badges on sidebar
function updateMenuCounts() {
  const counts = { all: 0, login: 0, card: 0, note: 0, identity: 0, favorites: 0 };

  vaultItems.forEach(item => {
    counts.all++;
    if (counts[item.type] !== undefined) counts[item.type]++;
    if (item.favorite) counts.favorites++;
  });

  // Update DOM badges
  document.getElementById('count-all').textContent = counts.all;
  document.getElementById('count-login').textContent = counts.login;
  document.getElementById('count-card').textContent = counts.card;
  document.getElementById('count-note').textContent = counts.note;
  document.getElementById('count-identity').textContent = counts.identity;
  document.getElementById('count-favorites').textContent = counts.favorites;

  // Header quick dashboard counts
  document.getElementById('stat-total').textContent = counts.login;
  document.getElementById('stat-fav').textContent = counts.favorites;

  // Render dynamic folders
  renderSidebarFolders();
}

// Gather all folders for input suggestions datalist
function populateFolderSuggestions() {
  const datalist = document.getElementById('folder-suggestions');
  if (!datalist) return;
  datalist.innerHTML = '';
  
  const folders = getFolderList();
  folders.forEach(folder => {
    const option = document.createElement('option');
    option.value = folder;
    datalist.appendChild(option);
  });
}

// Sidebar Category Toggles
function selectCategory(category, e) {
  if (e) e.preventDefault();
  activeCategory = category;
  
  // Update sidebar active classes
  document.querySelectorAll('.menu-item').forEach(el => el.classList.remove('active'));
  const target = document.querySelector(`.menu-item[data-category="${category}"]`);
  if (target) target.classList.add('active');

  // Activate vault panel
  showPanel('vault-list-panel');

  // Set header title
  const titleMap = {
    all: 'All Vault Items',
    login: 'Logins & Passwords',
    card: 'Credit Cards',
    note: 'Secure Notes',
    identity: 'Verified Identities',
    favorites: 'Starred Favorites'
  };
  document.getElementById('view-title').textContent = titleMap[category] || (category.startsWith('folder:') ? `Folder: ${category.substring(7)}` : 'Vault');
  
  // Render search results
  renderItems();
}

// Show specific layout panel (Vault list, Generator, Settings, etc.)
function showPanel(panelId) {
  document.querySelectorAll('.panel-view').forEach(p => p.classList.remove('active'));
  document.getElementById(panelId).classList.add('active');

  // Show search bar and header action buttons ONLY on Vault items view
  const headerActions = document.querySelector('.header-actions');
  const searchContainer = document.querySelector('.search-bar-container');
  const summaryRow = document.getElementById('summary-row');

  if (panelId === 'vault-list-panel') {
    if (headerActions) headerActions.style.display = 'flex';
    if (searchContainer) searchContainer.style.display = 'flex';
    if (summaryRow) summaryRow.style.display = 'grid';
  } else {
    if (headerActions) headerActions.style.display = 'none';
    if (searchContainer) searchContainer.style.display = 'none';
    if (summaryRow) summaryRow.style.display = 'none';
    
    // Clear sidebar active indicators
    if (panelId !== 'audit-panel' && panelId !== 'generator-panel' && panelId !== 'settings-panel' && panelId !== 'temp-email-panel' && panelId !== 'admin-panel') {
      document.querySelectorAll('.menu-item').forEach(el => el.classList.remove('active'));
    }
  }
}

// Navigation Helper: Password Generator
function showGeneratorPanel(e) {
  if (e) e.preventDefault();
  
  document.querySelectorAll('.menu-item').forEach(el => el.classList.remove('active'));
  document.querySelector('.menu-item[data-category="generator"]').classList.add('active');

  showPanel('generator-panel');
  runGenerator();
}

// Navigation Helper: Security Audit
function showAuditPanel(e) {
  if (e) e.preventDefault();
  
  document.querySelectorAll('.menu-item').forEach(el => el.classList.remove('active'));
  document.querySelector('.menu-item[data-category="audit"]').classList.add('active');

  showPanel('audit-panel');
  runSecurityAudit();
}

// Navigation Helper: Settings
function showSettingsPanel(e) {
  if (e) e.preventDefault();
  
  document.querySelectorAll('.menu-item').forEach(el => el.classList.remove('active'));
  document.querySelector('.menu-item[data-category="settings"]').classList.add('active');

  showPanel('settings-panel');
  checkDuressStatus();
}

// Handle real-time search filtering
function filterItems() {
  searchFilter = document.getElementById('search-input').value;
  renderItems();
}

// ==========================================================================
// DRAWER UI CONTROLLERS (ADD / EDIT / VIEW)
// ==========================================================================

function openDrawer() {
  document.getElementById('drawer-overlay').classList.add('active');
  document.getElementById('item-drawer').classList.add('active');
}

function closeDrawer() {
  document.getElementById('drawer-overlay').classList.remove('active');
  document.getElementById('item-drawer').classList.remove('active');
  document.getElementById('item-form').reset();
  document.getElementById('item-id').value = '';
}

// Open drawer to create new item
function openDrawerForNew() {
  document.getElementById('drawer-title').textContent = 'Add Secure Item';
  document.getElementById('delete-item-btn').style.display = 'none';
  document.getElementById('item-type').disabled = false;
  
  // Reset custom fields and history
  document.getElementById('custom-fields-container').innerHTML = '';
  document.getElementById('password-history-btn').style.display = 'none';
  document.getElementById('password-history-list').style.display = 'none';
  document.getElementById('drawer-totp-display').style.display = 'none';
  
  currentlyAttachedFile = null;
  document.getElementById('active-file-card').style.display = 'none';
  document.getElementById('file-upload-label').style.display = 'flex';
  
  // Set default type to match current sidebar category filter, or default to login
  const typeSelect = document.getElementById('item-type');
  if (['login', 'card', 'note', 'identity'].includes(activeCategory)) {
    typeSelect.value = activeCategory;
  } else {
    typeSelect.value = 'login';
  }
  typeSelect.disabled = false;
  syncCustomSelect(typeSelect);

  // If a folder is active, auto-populate the folder field
  const folderInput = document.getElementById('item-folder');
  if (activeCategory.startsWith('folder:')) {
    folderInput.value = activeCategory.substring(7);
  } else {
    folderInput.value = '';
  }

  adjustDrawerFields();
  openDrawer();
}

// Open drawer to view or edit existing item
function openDrawerForEdit(itemId) {
  const item = vaultItems.find(it => it.id === itemId);
  if (!item) return;

  document.getElementById('drawer-title').textContent = 'Edit Item';
  document.getElementById('item-id').value = item.id;
  const typeSelect = document.getElementById('item-type');
  typeSelect.value = item.type;
  typeSelect.disabled = true; // Cannot change type after creation
  syncCustomSelect(typeSelect);
  document.getElementById('item-name').value = item.name;
  document.getElementById('item-folder').value = item.folder || '';
  document.getElementById('item-favorite').checked = item.favorite;
  document.getElementById('item-notes').value = item.notes || '';

  // Reset custom fields and history
  document.getElementById('custom-fields-container').innerHTML = '';
  const historyList = document.getElementById('password-history-list');
  historyList.innerHTML = '';
  historyList.style.display = 'none';
  document.getElementById('password-history-btn').style.display = 'none';

  // Adjust fields based on item type
  adjustDrawerFields();

  // Populate specific fields
  if (item.type === 'login') {
    document.getElementById('login-item-username').value = item.username || '';
    document.getElementById('login-item-password').value = item.password || '';
    document.getElementById('login-item-password').type = 'password';
    document.getElementById('login-item-url').value = item.url || '';
    document.getElementById('login-item-totp').value = item.totp || '';
    updateDrawerTOTP();
    
    // Render password history if present
    if (item.passwordHistory && item.passwordHistory.length > 0) {
      document.getElementById('password-history-btn').style.display = 'inline-block';
      item.passwordHistory.forEach(entry => {
        const histRow = document.createElement('div');
        histRow.className = 'history-row';
        
        const dateStr = new Date(entry.date).toLocaleString();
        histRow.innerHTML = `
          <span class="history-date">${dateStr}</span>
          <span class="history-masked">••••••••</span>
          <button type="button" class="icon-btn" onclick="event.stopPropagation(); copyToClipboard('${escapeJSString(entry.password)}', 'Previous Password')" style="padding:2px;">
            <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="9" y="9" width="13" height="13" rx="2" ry="2"></rect><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"></path></svg>
          </button>
        `;
        historyList.appendChild(histRow);
      });
    }
  } else if (item.type === 'card') {
    document.getElementById('card-holder').value = item.cardholder || '';
    document.getElementById('card-number').value = item.cardNumber || '';
    document.getElementById('card-expiration').value = item.expiration || '';
    document.getElementById('card-cvv').value = item.cvv || '';
    document.getElementById('card-cvv').type = 'password';
  } else if (item.type === 'identity') {
    document.getElementById('identity-first-name').value = item.firstName || '';
    document.getElementById('identity-last-name').value = item.lastName || '';
    document.getElementById('identity-phone').value = item.phone || '';
    document.getElementById('identity-address').value = item.address || '';
  }

  // Populate Custom Fields
  if (item.customFields && item.customFields.length > 0) {
    item.customFields.forEach(field => {
      addCustomFieldRow(field.name, field.value, field.type);
    });
  }

  // Populate Attached File
  if (item.fileName) {
    currentlyAttachedFile = {
      name: item.fileName,
      type: item.fileType,
      size: item.fileSize,
      data: item.fileData, // encrypted base64 string
      isEncrypted: true
    };
    
    document.getElementById('attached-file-name').textContent = item.fileName;
    document.getElementById('attached-file-size').textContent = formatBytes(item.fileSize);
    document.getElementById('file-upload-label').style.display = 'none';
    document.getElementById('active-file-card').style.display = 'flex';
  } else {
    currentlyAttachedFile = null;
    document.getElementById('active-file-card').style.display = 'none';
    document.getElementById('file-upload-label').style.display = 'flex';
  }

  document.getElementById('delete-item-btn').style.display = 'block';
  openDrawer();
}

// Toggle field visibility inside drawer form
function adjustDrawerFields() {
  const type = document.getElementById('item-type').value;
  
  // Hide all dynamic section wrappers
  document.querySelectorAll('.type-fields').forEach(el => el.classList.remove('active'));

  // Show the matching section
  const section = document.getElementById(`fields-${type}`);
  if (section) section.classList.add('active');
}

// Toggle password visibility (show/hide text)
function toggleFieldVisibility(fieldId) {
  const el = document.getElementById(fieldId);
  const wrapper = el.parentElement;
  const eyeIcon = wrapper.querySelector('.eye-icon');

  if (el.type === 'password') {
    el.type = 'text';
    // Change SVG eye to open or eye-off (here we just style/hue shift for simplicity or update path)
    eyeIcon.style.color = 'var(--primary)';
  } else {
    el.type = 'password';
    eyeIcon.style.color = 'var(--text-secondary)';
  }
}

// Generate password directly into a drawer input field
function generatePasswordForField(fieldId) {
  const pass = generatePassword({ length: 18, upper: true, lower: true, numbers: true, symbols: true });
  const field = document.getElementById(fieldId);
  field.value = pass;
  field.type = 'text'; // Make it visible to verify
  
  // Find eye icon in context wrapper and color it active
  const eyeIcon = field.parentElement.querySelector('.eye-icon');
  if (eyeIcon) eyeIcon.style.color = 'var(--primary)';
  
  showToast('Secure password generated!', 'info');
}

// Save Vault Item (Create or Update)
async function saveItem(e) {
  e.preventDefault();
  
  const token = sessionStorage.getItem('token');
  const { cryptoKey } = getSessionKeys();

  if (!token || !cryptoKey) {
    lockVault();
    return;
  }

  const id = document.getElementById('item-id').value;
  const type = document.getElementById('item-type').value;
  const name = document.getElementById('item-name').value.trim();
  const folder = document.getElementById('item-folder').value.trim();
  const favorite = document.getElementById('item-favorite').checked;
  const notes = document.getElementById('item-notes').value;

  const saveBtn = document.getElementById('save-item-btn');
  saveBtn.disabled = true;
  saveBtn.textContent = 'Encrypting & Saving...';

  try {
    // 1. Client-side encrypt base fields
    const encryptedName = await encryptText(name, cryptoKey);
    const encryptedFolder = folder ? await encryptText(folder, cryptoKey) : '';
    const encryptedNotes = notes ? await encryptText(notes, cryptoKey) : '';

    const payload = {
      type,
      name: encryptedName,
      folder: encryptedFolder,
      favorite: favorite ? 1 : 0,
      notes: encryptedNotes,
      username: '',
      password: '',
      url: '',
      fields: '',
      file_name: null,
      file_type: null,
      file_data: null,
      password_history: null
    };

    // Parse custom fields from UI
    const customFields = [];
    const nameInputs = document.querySelectorAll('.custom-field-name');
    const valInputs = document.querySelectorAll('.custom-field-value');
    const typeSelects = document.querySelectorAll('.custom-field-type');
    
    for (let idx = 0; idx < nameInputs.length; idx++) {
      const fName = nameInputs[idx].value.trim();
      const fVal = valInputs[idx].value;
      const fType = typeSelects[idx].value;
      if (fName) {
        customFields.push({ name: fName, value: fVal, type: fType });
      }
    }

    // 2. Client-side encrypt type-specific fields & package custom fields
    if (type === 'login') {
      const u = document.getElementById('login-item-username').value.trim();
      const p = document.getElementById('login-item-password').value;
      const url = document.getElementById('login-item-url').value.trim();
      const totp = document.getElementById('login-item-totp').value.trim();

      payload.username = u ? await encryptText(u, cryptoKey) : '';
      payload.password = p ? await encryptText(p, cryptoKey) : '';
      payload.url = url ? await encryptText(url, cryptoKey) : '';

      // Encrypt custom fields and TOTP seed together
      const extraFields = JSON.stringify({ customFields, totp });
      payload.fields = await encryptText(extraFields, cryptoKey);
      
      // History tracking: if existing item, compare passwords
      if (id) {
        const oldItem = vaultItems.find(it => it.id === id);
        if (oldItem && oldItem.password !== p) {
          // Password changed! Add old one to history
          const history = oldItem.passwordHistory || [];
          if (oldItem.password) {
            history.unshift({ password: oldItem.password, date: new Date().toISOString() });
          }
          // limit to 10 entries
          const trimmedHistory = history.slice(0, 10);
          payload.password_history = await encryptText(JSON.stringify(trimmedHistory), cryptoKey);
        } else if (oldItem) {
          // Keep old history
          payload.password_history = oldItem.passwordHistory && oldItem.passwordHistory.length > 0
            ? await encryptText(JSON.stringify(oldItem.passwordHistory), cryptoKey)
            : null;
        }
      }
      
    } else if (type === 'card') {
      const holder = document.getElementById('card-holder').value.trim();
      const number = document.getElementById('card-number').value.trim();
      const expiry = document.getElementById('card-expiration').value.trim();
      const cvv = document.getElementById('card-cvv').value;

      payload.username = holder ? await encryptText(holder, cryptoKey) : '';
      payload.password = number ? await encryptText(number, cryptoKey) : '';
      payload.url = expiry ? await encryptText(expiry, cryptoKey) : '';

      // Encrypt extra fields + custom fields
      const extraFields = JSON.stringify({ cvv, customFields });
      payload.fields = await encryptText(extraFields, cryptoKey);
      
    } else if (type === 'identity') {
      const first = document.getElementById('identity-first-name').value.trim();
      const last = document.getElementById('identity-last-name').value.trim();
      const phone = document.getElementById('identity-phone').value.trim();
      const address = document.getElementById('identity-address').value.trim();

      // Encrypt identity fields + custom fields
      const extraFields = JSON.stringify({ firstName: first, lastName: last, phone, address, customFields });
      payload.fields = await encryptText(extraFields, cryptoKey);
    } else if (type === 'note') {
      // Encrypt custom fields
      const extraFields = JSON.stringify({ customFields });
      payload.fields = await encryptText(extraFields, cryptoKey);
    }

    // 3. Handle File Attachment encryption
    if (currentlyAttachedFile) {
      if (currentlyAttachedFile.isEncrypted) {
        // File wasn't changed, just copy encrypted database fields from original
        const origItem = vaultItems.find(it => it.id === id);
        if (origItem) {
          payload.file_name = origItem.fileName ? await encryptText(currentlyAttachedFile.name, cryptoKey) : null;
          payload.file_type = origItem.fileType ? await encryptText(currentlyAttachedFile.type, cryptoKey) : null;
          payload.file_data = currentlyAttachedFile.data; // this is already the encrypted data
        }
      } else {
        // Newly uploaded file, encrypt it now
        payload.file_name = await encryptText(currentlyAttachedFile.name, cryptoKey);
        payload.file_type = await encryptText(currentlyAttachedFile.type, cryptoKey);
        payload.file_data = await encryptText(currentlyAttachedFile.data, cryptoKey);
      }
    }

    // 4. Send encrypted payload to server
    const urlPath = id ? `/api/items/${id}` : '/api/items';
    const method = id ? 'PUT' : 'POST';

    const response = await fetch(urlPath, {
      method: method,
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${token}`
      },
      body: JSON.stringify(payload)
    });

    const data = await response.json();

    if (response.ok) {
      showToast(id ? 'Vault item updated!' : 'Item added securely!', 'success');
      closeDrawer();
      await loadItems(); // Refresh and decrypt all
    } else {
      showToast(data.error || 'Failed to save item', 'error');
    }
  } catch (err) {
    console.error(err);
    showToast('Failed to encrypt or save the item.', 'error');
  } finally {
    saveBtn.disabled = false;
    saveBtn.textContent = 'Save Securely';
  }
}

// Delete Vault Item
async function confirmDeleteItem() {
  const id = document.getElementById('item-id').value;
  if (!id) return;

  if (!confirm('Are you sure you want to delete this secure item permanently?')) {
    return;
  }

  const token = sessionStorage.getItem('token');
  if (!token) {
    lockVault();
    return;
  }

  try {
    const response = await fetch(`/api/items/${id}`, {
      method: 'DELETE',
      headers: { 'Authorization': `Bearer ${token}` }
    });

    const data = await response.json();

    if (response.ok) {
      showToast('Item deleted successfully', 'success');
      closeDrawer();
      await loadItems();
    } else {
      showToast(data.error || 'Failed to delete item', 'error');
    }
  } catch (err) {
    console.error(err);
    showToast('Failed to delete item.', 'error');
  }
}

// ==========================================================================
// INTERACTIVE PASSWORD GENERATOR (PANEL)
// ==========================================================================

function updateGenLength(val) {
  document.getElementById('gen-length-val').textContent = val;
  runGenerator();
}

// Generate password and update strength bars
function runGenerator() {
  const length = parseInt(document.getElementById('gen-length').value, 10);
  const upper = document.getElementById('gen-upper').checked;
  const lower = document.getElementById('gen-lower').checked;
  const numbers = document.getElementById('gen-numbers').checked;
  const symbols = document.getElementById('gen-symbols').checked;

  const resultInput = document.getElementById('gen-password-output');

  if (!upper && !lower && !numbers && !symbols) {
    resultInput.value = 'Select at least one option';
    updateStrengthIndicator(0);
    return;
  }

  const password = generatePassword({ length, upper, lower, numbers, symbols });
  resultInput.value = password;

  // Calculate entropy/strength
  let score = 0;
  if (password.length >= 8) score += 1;
  if (password.length >= 14) score += 1;
  if (password.length >= 18) score += 1;
  if (upper && lower) score += 1;
  if (numbers) score += 1;
  if (symbols) score += 1;

  let strengthPct = 0;
  if (score <= 2) strengthPct = 25; // weak
  else if (score <= 4) strengthPct = 60; // medium
  else strengthPct = 100; // strong

  updateStrengthIndicator(strengthPct);
}

function updateStrengthIndicator(percent) {
  const indicator = document.getElementById('gen-strength-indicator');
  const label = document.getElementById('gen-strength-label');

  indicator.style.width = `${percent}%`;
  indicator.className = 'strength-fill';

  if (percent === 0) {
    label.textContent = 'None';
    indicator.style.width = '0';
  } else if (percent <= 25) {
    label.textContent = 'Weak';
    label.style.color = 'var(--danger)';
    indicator.classList.add('strength-weak');
  } else if (percent <= 60) {
    label.textContent = 'Medium';
    label.style.color = 'var(--warning)';
    indicator.classList.add('strength-medium');
  } else {
    label.textContent = 'Strong';
    label.style.color = 'var(--success)';
    indicator.classList.add('strength-strong');
  }
}

// Copy password from Generator Panel
function copyPasswordFromGen() {
  const pass = document.getElementById('gen-password-output').value;
  if (pass && pass !== 'Select at least one option') {
    copyToClipboard(pass, 'Password');
  }
}

// ==========================================================================
// SECURITY AUDIT CONTROLLERS
// ==========================================================================

function runSecurityAudit() {
  const issuesContainer = document.getElementById('audit-issues-container');
  issuesContainer.innerHTML = '';

  let weakCount = 0;
  let reusedMap = new Map(); // password -> array of items
  let reusedCount = 0;
  let secureCount = 0;

  // 1. Group and analyze passwords
  vaultItems.forEach(item => {
    if (item.type !== 'login' || !item.password) return;

    // Check Weak (length < 12, or just numbers/letters only)
    const isWeak = item.password.length < 12 || !/[a-zA-Z]/.test(item.password) || !/[0-9]/.test(item.password);
    if (isWeak) {
      weakCount++;
    }

    // Reuse tracking
    const list = reusedMap.get(item.password) || [];
    list.push(item);
    reusedMap.set(item.password, list);
  });

  // Calculate reused totals & compile UI issues
  const reusedList = [];
  const weakList = [];

  reusedMap.forEach((items, password) => {
    if (items.length > 1) {
      reusedCount += items.length;
      items.forEach(item => {
        reusedList.push({ item, passwordLength: password.length });
      });
    }
  });

  vaultItems.forEach(item => {
    if (item.type !== 'login' || !item.password) return;
    
    const isWeak = item.password.length < 12 || !/[a-zA-Z]/.test(item.password) || !/[0-9]/.test(item.password);
    if (isWeak) {
      weakList.push(item);
    }

    // Is it completely secure? (Not weak, and not reused)
    const isReused = (reusedMap.get(item.password) || []).length > 1;
    if (!isWeak && !isReused) {
      secureCount++;
    }
  });

  // 2. Render Audit Panel Stats
  document.getElementById('audit-weak-count').textContent = weakCount;
  document.getElementById('audit-reused-count').textContent = reusedCount;
  document.getElementById('audit-secure-count').textContent = secureCount;
  
  // Dashboard warning card count updates
  document.getElementById('stat-weak').textContent = weakCount + reusedCount;
  const auditAlertEl = document.getElementById('audit-alert-count');
  if (auditAlertEl) {
    const totalIssues = weakCount + reusedCount;
    auditAlertEl.textContent = totalIssues;
    auditAlertEl.style.display = totalIssues > 0 ? 'inline-block' : 'none';
  }

  // 3. Render Issues List
  if (weakList.length === 0 && reusedList.length === 0) {
    issuesContainer.innerHTML = `
      <div class="empty-state" style="padding:20px;">
        <svg width="48" height="48" viewBox="0 0 24 24" fill="none" stroke="var(--success)" stroke-width="2" style="margin-bottom:12px;"><path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"></path><polyline points="22 4 12 14.01 9 11.01"></polyline></svg>
        <h3>Looking Great!</h3>
        <p>No password reuse or weak credentials detected. Your vault is in perfect shape.</p>
      </div>
    `;
    return;
  }

  // Render Weak Password Issues
  weakList.forEach(item => {
    const card = document.createElement('div');
    card.className = 'audit-issue-card';
    card.innerHTML = `
      <div class="issue-left">
        <div class="issue-icon-danger">
          <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"></path><line x1="12" y1="9" x2="12" y2="13"></line><line x1="12" y1="17" x2="12.01" y2="17"></line></svg>
        </div>
        <div class="issue-details">
          <h4>Weak Password: ${escapeHTML(item.name)}</h4>
          <p>Password is too short (${item.password ? item.password.length : 0} characters) or lacks character diversity.</p>
        </div>
      </div>
      <button class="btn btn-secondary btn-glow" onclick="openDrawerForEdit('${item.id}')">
        <span>Change</span>
      </button>
    `;
    issuesContainer.appendChild(card);
  });

  // Render Reused Password Issues
  reusedList.forEach(issue => {
    const card = document.createElement('div');
    card.className = 'audit-issue-card';
    card.innerHTML = `
      <div class="issue-left">
        <div class="issue-icon-warning">
          <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"></path><line x1="12" y1="9" x2="12" y2="13"></line><line x1="12" y1="17" x2="12.01" y2="17"></line></svg>
        </div>
        <div class="issue-details">
          <h4>Reused Password: ${escapeHTML(issue.item.name)}</h4>
          <p>This password is used across multiple credentials in your vault, risking multiple breaches.</p>
        </div>
      </div>
      <button class="btn btn-secondary btn-glow" onclick="openDrawerForEdit('${issue.item.id}')">
        <span>Change</span>
      </button>
    `;
    issuesContainer.appendChild(card);
  });
}

// ==========================================================================
// IMPORT & EXPORT (CSV / SETTINGS)
// ==========================================================================

// Export decrypted items to client-side CSV download
function exportCSV() {
  if (vaultItems.length === 0) {
    showToast('Nothing to export', 'error');
    return;
  }

  try {
    const headers = ['Type', 'Title', 'Username/Holder', 'Password/Number', 'URL/Expiry', 'Folder', 'Notes'];
    const rows = vaultItems.map(item => {
      let mainUser = '';
      let mainPass = '';
      let mainUrl = '';
      
      if (item.type === 'login') {
        mainUser = item.username || '';
        mainPass = item.password || '';
        mainUrl = item.url || '';
      } else if (item.type === 'card') {
        mainUser = item.cardholder || '';
        mainPass = item.cardNumber || '';
        mainUrl = item.expiration || '';
      }

      return [
        item.type,
        item.name || '',
        mainUser,
        mainPass,
        mainUrl,
        item.folder || '',
        item.notes || ''
      ];
    });

    const csvContent = [headers, ...rows]
      .map(row => row.map(val => `"${val.replace(/"/g, '""')}"`).join(','))
      .join('\n');

    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    
    link.setAttribute('href', url);
    link.setAttribute('download', `antigravity_vault_export_${Date.now()}.csv`);
    link.style.visibility = 'hidden';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);

    showToast('CSV vault export downloaded!', 'success');
  } catch (err) {
    console.error(err);
    showToast('Failed to export vault data', 'error');
  }
}

// Parse imported CSV file client-side, encrypt each row, and upload to DB
async function importCSV(e) {
  const file = e.target.files[0];
  if (!file) return;

  const token = sessionStorage.getItem('token');
  const { cryptoKey } = getSessionKeys();

  if (!token || !cryptoKey) {
    lockVault();
    return;
  }

  toggleCryptoOverlay(true, 'Importing CSV Data...', 'Reading file and encrypting each vault item using client-side AES-GCM-256...');

  const reader = new FileReader();
  reader.onload = async (event) => {
    try {
      const csvText = event.target.result;
      const parsedRows = parseCSV(csvText);

      if (parsedRows.length <= 1) {
        throw new Error('CSV file is empty or formatted incorrectly');
      }

      // Check header format
      const headers = parsedRows[0].map(h => h.toLowerCase().trim());
      
      // Let's import all items sequentially
      let importCount = 0;
      
      for (let i = 1; i < parsedRows.length; i++) {
        const row = parsedRows[i];
        if (row.length < 2 || !row[1]) continue; // Skip if title/name is empty

        const type = row[0] || 'login';
        const name = row[1];
        const username = row[2] || '';
        const password = row[3] || '';
        const url = row[4] || '';
        const folder = row[5] || '';
        const notes = row[6] || '';

        // Encrypt locally
        const encryptedName = await encryptText(name, cryptoKey);
        const encryptedFolder = folder ? await encryptText(folder, cryptoKey) : '';
        const encryptedNotes = notes ? await encryptText(notes, cryptoKey) : '';

        const payload = {
          type,
          name: encryptedName,
          folder: encryptedFolder,
          notes: encryptedNotes,
          favorite: 0
        };

        if (type === 'login') {
          payload.username = username ? await encryptText(username, cryptoKey) : '';
          payload.password = password ? await encryptText(password, cryptoKey) : '';
          payload.url = url ? await encryptText(url, cryptoKey) : '';
        } else if (type === 'card') {
          payload.username = username ? await encryptText(username, cryptoKey) : '';
          payload.password = password ? await encryptText(password, cryptoKey) : '';
          payload.url = url ? await encryptText(url, cryptoKey) : '';
        }

        // POST to backend
        const response = await fetch('/api/items', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'Authorization': `Bearer ${token}`
          },
          body: JSON.stringify(payload)
        });

        if (response.ok) {
          importCount++;
        }
      }

      toggleCryptoOverlay(false);
      showToast(`Successfully imported ${importCount} items!`, 'success');
      
      // Reset input element
      e.target.value = '';
      await loadItems(); // Refresh vault list

    } catch (err) {
      console.error(err);
      toggleCryptoOverlay(false);
      showToast(err.message || 'Failed to parse or import CSV.', 'error');
    }
  };

  reader.readAsText(file);
}

// Simple RFC 4180-compliant CSV parser
function parseCSV(text) {
  const lines = [];
  let row = [""];
  let inQuotes = false;

  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    const next = text[i+1];
    
    if (c === '"') {
      if (inQuotes && next === '"') {
        row[row.length - 1] += '"'; // escaped quote
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (c === ',' && !inQuotes) {
      row.push('');
    } else if ((c === '\r' || c === '\n') && !inQuotes) {
      if (c === '\r' && next === '\n') {
        i++;
      }
      lines.push(row);
      row = [''];
    } else {
      row[row.length - 1] += c;
    }
  }
  
  if (row.length > 1 || row[0] !== '') {
    lines.push(row);
  }
  
  return lines;
}

// Settings: Inactivity lock timing trigger
function changeAutoLockSetting(value) {
  if (value === 'never') {
    autoLockMinutes = null;
    showToast('Inactivity Auto-Lock disabled', 'warning');
  } else {
    autoLockMinutes = parseInt(value, 10);
    showToast(`Inactivity Auto-Lock set to ${autoLockMinutes}m`, 'success');
  }
  resetInactivityTimer();
}

// Inactivity monitor
function resetInactivityTimer() {
  if (autoLockTimer) {
    clearTimeout(autoLockTimer);
  }

  // If token or keys aren't active, no need to monitor
  const token = sessionStorage.getItem('token');
  if (!token || !autoLockMinutes) return;

  autoLockTimer = setTimeout(() => {
    lockVault();
    showToast('Session locked due to inactivity.', 'info');
  }, autoLockMinutes * 60 * 1000);
}

// ==========================================================================
// TOAST NOTIFICATIONS & SANITIZATION UTILS
// ==========================================================================

// Display toast popup messages
function showToast(message, type = 'info') {
  const container = document.getElementById('toast-container');
  if (!container) return;

  const toast = document.createElement('div');
  toast.className = `toast toast-${type}`;
  
  let icon = '';
  if (type === 'success') {
    icon = `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="var(--success)" stroke-width="2.5"><polyline points="20 6 9 17 4 12"></polyline></svg>`;
  } else if (type === 'error') {
    icon = `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="var(--danger)" stroke-width="2.5"><line x1="18" y1="6" x2="6" y2="18"></line><line x1="6" y1="6" x2="18" y2="18"></line></svg>`;
  } else {
    icon = `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="var(--primary)" stroke-width="2.5"><circle cx="12" cy="12" r="10"></circle><line x1="12" y1="16" x2="12" y2="12"></line><line x1="12" y1="8" x2="12.01" y2="8"></line></svg>`;
  }

  toast.innerHTML = `${icon}<span>${escapeHTML(message)}</span>`;
  container.appendChild(toast);

  // Fade out and remove
  setTimeout(() => {
    toast.classList.add('fade-out');
    toast.addEventListener('animationend', () => toast.remove());
  }, 4000);
}

// Copy plain text to clipboard
async function copyToClipboard(text, fieldName = 'Text') {
  try {
    await navigator.clipboard.writeText(text);
    showToast(`${fieldName} copied to clipboard!`, 'success');
  } catch (err) {
    console.error(err);
    showToast('Failed to copy to clipboard', 'error');
  }
}

// String escaping helper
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

// JS string escape for safe inline execution (e.g. onclick arguments)
function escapeJSString(str) {
  if (!str) return '';
  return str.replace(/\\/g, '\\\\').replace(/'/g, "\\'").replace(/"/g, '\\"').replace(/\n/g, '\\n').replace(/\r/g, '\\r');
}

// ==========================================================================
// NEW PREMIUM FEATURES: PASSWORD HISTORY, CUSTOM FIELDS, SECURE ATTACHMENTS
// ==========================================================================

// Toggle password history collapsible section
function togglePasswordHistoryView() {
  const el = document.getElementById('password-history-list');
  el.style.display = el.style.display === 'none' ? 'block' : 'none';
}

// Add custom field row in UI drawer
function addCustomFieldRow(name = '', value = '', type = 'text') {
  const container = document.getElementById('custom-fields-container');
  const rowId = 'custom_field_' + Math.random().toString(36).substr(2, 9);
  
  const row = document.createElement('div');
  row.className = 'custom-field-row';
  
  row.innerHTML = `
    <input type="text" class="custom-field-name" placeholder="Field Name (e.g. PIN)" value="${escapeHTML(name)}" required>
    <div class="custom-field-value-wrapper ${type === 'hidden' ? 'has-toggle' : 'no-toggle'}">
      <input type="${type === 'hidden' ? 'password' : 'text'}" id="${rowId}_val" class="custom-field-value" placeholder="Field Value" value="${escapeHTML(value)}" required>
      ${type === 'hidden' ? `
        <button type="button" class="custom-field-visibility-btn" onclick="toggleCustomFieldVisibility(this, '${rowId}_val')">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" class="eye-icon"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"></path><circle cx="12" cy="12" r="3"></circle></svg>
        </button>
      ` : ''}
    </div>
    <select class="custom-field-type" onchange="handleCustomFieldTypeChange(this, '${rowId}_val')">
      <option value="text" ${type === 'text' ? 'selected' : ''}>Text</option>
      <option value="hidden" ${type === 'hidden' ? 'selected' : ''}>Hidden</option>
    </select>
    <button type="button" class="icon-btn custom-field-delete-btn" onclick="removeCustomFieldRow(this)">
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><line x1="18" y1="6" x2="6" y2="18"></line><line x1="6" y1="6" x2="18" y2="18"></line></svg>
    </button>
  `;
  container.appendChild(row);
}

// Remove custom field row
function removeCustomFieldRow(button) {
  button.parentElement.remove();
}

// Handle Custom Field select type change
function handleCustomFieldTypeChange(selectEl, inputId) {
  const inputEl = document.getElementById(inputId);
  const container = inputEl.parentElement;
  
  // Clean existing toggle button
  const existingBtn = container.querySelector('button');
  if (existingBtn) existingBtn.remove();
  
  if (selectEl.value === 'hidden') {
    inputEl.type = 'password';
    container.className = 'custom-field-value-wrapper has-toggle';
    
    // Inject eye toggle button
    const eyeBtn = document.createElement('button');
    eyeBtn.type = 'button';
    eyeBtn.className = 'custom-field-visibility-btn';
    eyeBtn.onclick = function() { toggleCustomFieldVisibility(eyeBtn, inputId); };
    eyeBtn.innerHTML = `
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" class="eye-icon"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"></path><circle cx="12" cy="12" r="3"></circle></svg>
    `;
    container.appendChild(eyeBtn);
  } else {
    inputEl.type = 'text';
    container.className = 'custom-field-value-wrapper no-toggle';
  }
}

// Toggle custom field masked text visibility
function toggleCustomFieldVisibility(btn, inputId) {
  const inputEl = document.getElementById(inputId);
  const eyeIcon = btn.querySelector('.eye-icon');
  
  if (inputEl.type === 'password') {
    inputEl.type = 'text';
    eyeIcon.style.color = 'var(--primary)';
  } else {
    inputEl.type = 'password';
    eyeIcon.style.color = 'var(--text-secondary)';
  }
}

// Handle file selection & reading locally
function handleFileSelected(e) {
  const file = e.target.files[0];
  if (!file) return;

  const MAX_SIZE = 3 * 1024 * 1024; // 3MB limit
  if (file.size > MAX_SIZE) {
    showToast('File size exceeds the 3MB limit.', 'error');
    e.target.value = '';
    return;
  }

  const reader = new FileReader();
  reader.onload = function(event) {
    const base64Data = event.target.result.split(',')[1];
    currentlyAttachedFile = {
      name: file.name,
      type: file.type,
      size: file.size,
      data: base64Data,
      isEncrypted: false
    };

    // Update file card
    document.getElementById('attached-file-name').textContent = file.name;
    document.getElementById('attached-file-size').textContent = formatBytes(file.size);
    document.getElementById('file-upload-label').style.display = 'none';
    document.getElementById('active-file-card').style.display = 'flex';
    
    showToast('File attached! Will be encrypted upon saving.', 'success');
  };
  
  reader.onerror = function() {
    showToast('Failed to read file.', 'error');
  };
  
  reader.readAsDataURL(file);
}

// Clear current file attachment
function removeAttachedFile() {
  currentlyAttachedFile = null;
  document.getElementById('item-file-input').value = '';
  document.getElementById('active-file-card').style.display = 'none';
  document.getElementById('file-upload-label').style.display = 'flex';
  showToast('File attachment removed.', 'info');
}

// Decrypt and trigger local browser download
async function downloadAttachedFile() {
  if (!currentlyAttachedFile) return;

  const { cryptoKey } = getSessionKeys();
  if (!cryptoKey) {
    showToast('Vault credentials cleared. Re-login required.', 'error');
    return;
  }

  toggleCryptoOverlay(true, 'Decrypting Attachment...', 'Decrypting file locally in browser using Web Crypto AES-GCM-256...');

  setTimeout(async () => {
    try {
      let base64Data = currentlyAttachedFile.data;
      if (currentlyAttachedFile.isEncrypted) {
        // Decrypt base64 data
        base64Data = await decryptText(currentlyAttachedFile.data, cryptoKey);
      }

      // Convert base64 to byte array
      const byteCharacters = atob(base64Data);
      const byteNumbers = new Array(byteCharacters.length);
      for (let i = 0; i < byteCharacters.length; i++) {
        byteNumbers[i] = byteCharacters.charCodeAt(i);
      }
      const byteArray = new Uint8Array(byteNumbers);
      const blob = new Blob([byteArray], { type: currentlyAttachedFile.type });

      // Trigger standard local browser file download
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = currentlyAttachedFile.name;
      link.style.display = 'none';
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      URL.revokeObjectURL(url);

      toggleCryptoOverlay(false);
      showToast('File decrypted and downloaded!', 'success');
    } catch (err) {
      console.error(err);
      toggleCryptoOverlay(false);
      showToast('Failed to decrypt attachment.', 'error');
    }
  }, 100);
}

// Bytes formatting utility
function formatBytes(bytes, decimals = 2) {
  if (bytes === 0) return '0 Bytes';
  const k = 1024;
  const dm = decimals < 0 ? 0 : decimals;
  const sizes = ['Bytes', 'KB', 'MB', 'GB'];
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  return parseFloat((bytes / Math.pow(k, i)).toFixed(dm)) + ' ' + sizes[i];
}

// Premium Shadcn-style custom dropdown selectors
function initCustomSelects() {
  const selects = document.querySelectorAll('select:not(.custom-field-type)');
  
  selects.forEach(select => {
    if (select.dataset.customized === 'true') return;
    
    const wrapper = document.createElement('div');
    wrapper.className = `custom-select-container ${select.id}-custom-select`;
    wrapper.id = `${select.id}-custom-container`;
    
    const trigger = document.createElement('button');
    trigger.type = 'button';
    trigger.className = 'custom-select-trigger';
    trigger.innerHTML = `
      <span class="custom-select-value"></span>
      <svg class="custom-select-chevron" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
        <polyline points="6 9 12 15 18 9"></polyline>
      </svg>
    `;
    
    const dropdown = document.createElement('div');
    dropdown.className = 'custom-select-dropdown';
    
    const updateDropdownOptions = () => {
      dropdown.innerHTML = '';
      Array.from(select.options).forEach(option => {
        const item = document.createElement('div');
        item.className = 'custom-select-item';
        if (option.value === select.value) {
          item.classList.add('selected');
        }
        item.dataset.value = option.value;
        
        // Custom icons for categories in Item Type select
        let iconHtml = '';
        if (select.id === 'item-type') {
          if (option.value === 'login') {
            iconHtml = `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" style="margin-right:8px; color: var(--primary);"><rect x="3" y="11" width="18" height="11" rx="2" ry="2"></rect><path d="M7 11V7a5 5 0 0 1 10 0v4"></path></svg>`;
          } else if (option.value === 'card') {
            iconHtml = `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" style="margin-right:8px; color: #3b82f6;"><rect x="1" y="4" width="22" height="16" rx="2" ry="2"></rect><line x1="1" y1="10" x2="23" y2="10"></line></svg>`;
          } else if (option.value === 'note') {
            iconHtml = `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" style="margin-right:8px; color: var(--success);"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"></path><polyline points="14 2 14 8 20 8"></polyline></svg>`;
          } else if (option.value === 'identity') {
            iconHtml = `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" style="margin-right:8px; color: #a855f7;"><path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"></path><circle cx="12" cy="7" r="4"></circle></svg>`;
          }
        }
        
        let checkmarkHtml = '';
        if (option.value === select.value) {
          checkmarkHtml = `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" style="margin-left: auto; color: var(--primary);"><polyline points="20 6 9 17 4 12"></polyline></svg>`;
        }
        
        item.innerHTML = `${iconHtml}<span>${option.text}</span>${checkmarkHtml}`;
        
        item.addEventListener('click', (e) => {
          e.stopPropagation();
          select.value = option.value;
          select.dispatchEvent(new Event('change'));
          syncCustomSelect(select);
          closeAllDropdowns();
        });
        
        dropdown.appendChild(item);
      });
    };
    
    trigger.addEventListener('click', (e) => {
      e.stopPropagation();
      const isOpen = wrapper.classList.contains('open');
      closeAllDropdowns();
      if (!isOpen && !select.disabled) {
        updateDropdownOptions();
        wrapper.classList.add('open');
      }
    });
    
    select.style.display = 'none';
    select.dataset.customized = 'true';
    
    wrapper.appendChild(trigger);
    wrapper.appendChild(dropdown);
    select.parentNode.insertBefore(wrapper, select.nextSibling);
    
    syncCustomSelect(select);
  });
}

// Synchronize custom select UI state with native select state
function syncCustomSelect(selectEl) {
  const container = document.getElementById(`${selectEl.id}-custom-container`);
  if (!container) return;
  
  const trigger = container.querySelector('.custom-select-trigger');
  const valSpan = trigger.querySelector('.custom-select-value');
  const selectedOption = selectEl.options[selectEl.selectedIndex];
  
  let iconHtml = '';
  if (selectEl.id === 'item-type' && selectedOption) {
    const val = selectedOption.value;
    if (val === 'login') {
      iconHtml = `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" style="margin-right:8px; color: var(--primary);"><rect x="3" y="11" width="18" height="11" rx="2" ry="2"></rect><path d="M7 11V7a5 5 0 0 1 10 0v4"></path></svg>`;
    } else if (val === 'card') {
      iconHtml = `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" style="margin-right:8px; color: #3b82f6;"><rect x="1" y="4" width="22" height="16" rx="2" ry="2"></rect><line x1="1" y1="10" x2="23" y2="10"></line></svg>`;
    } else if (val === 'note') {
      iconHtml = `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" style="margin-right:8px; color: var(--success);"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"></path><polyline points="14 2 14 8 20 8"></polyline></svg>`;
    } else if (val === 'identity') {
      iconHtml = `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" style="margin-right:8px; color: #a855f7;"><path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"></path><circle cx="12" cy="7" r="4"></circle></svg>`;
    }
  }
  
  valSpan.innerHTML = selectedOption ? `${iconHtml}${selectedOption.text}` : 'Select...';
  
  if (selectEl.disabled) {
    container.classList.add('disabled');
  } else {
    container.classList.remove('disabled');
  }
}

function closeAllDropdowns() {
  document.querySelectorAll('.custom-select-container').forEach(el => {
    el.classList.remove('open');
  });
}

// Close custom dropdowns on clicking outside
document.addEventListener('click', () => {
  closeAllDropdowns();
});

// Setup or update Decoy/Duress Password
async function setupDuress() {
  const decoyPass = document.getElementById('decoy-password').value;
  const decoyPassConfirm = document.getElementById('decoy-password-confirm').value;
  
  if (!decoyPass) {
    showToast('Please enter a decoy password', 'error');
    return;
  }
  
  if (decoyPass !== decoyPassConfirm) {
    showToast('Decoy passwords do not match', 'error');
    return;
  }
  
  const token = sessionStorage.getItem('token');
  const cachedUsername = sessionStorage.getItem('username');
  if (!token || !cachedUsername) {
    lockVault();
    return;
  }
  
  toggleCryptoOverlay(true, 'Deriving Decoy Keys...', 'Deriving keys for the decoy vault locally using PBKDF2 (100k rounds)...');
  
  setTimeout(async () => {
    try {
      // Fetch user salt from server
      const saltRes = await fetch(`/api/auth/salt?username=${encodeURIComponent(cachedUsername)}`);
      if (!saltRes.ok) throw new Error('Could not retrieve vault parameter');
      const { salt } = await saltRes.json();
      
      // Derive Auth & Encryption Keys for decoy
      const { authKey } = await deriveKeys(decoyPass, cachedUsername, salt);
      
      // Send decoy authKey to server to store as duress_hash
      const response = await fetch('/api/auth/setup-duress', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`
        },
        body: JSON.stringify({ duressAuthKey: authKey })
      });
      
      const data = await response.json();
      toggleCryptoOverlay(false);
      
      if (response.ok) {
        showToast('Decoy Vault (Duress Mode) successfully configured!', 'success');
        document.getElementById('decoy-password').value = '';
        document.getElementById('decoy-password-confirm').value = '';
        await checkDuressStatus();
      } else {
        showToast(data.error || 'Failed to setup decoy vault', 'error');
      }
    } catch (err) {
      console.error(err);
      toggleCryptoOverlay(false);
      showToast('Key derivation or setup failed.', 'error');
    }
  }, 100);
}

// Disable decoy vault
async function disableDuress() {
  if (!confirm('Are you sure you want to disable the Decoy Vault? Any decoy items created will remain in the database but you will no longer be able to log into them.')) {
    return;
  }
  
  const token = sessionStorage.getItem('token');
  if (!token) {
    lockVault();
    return;
  }
  
  try {
    const response = await fetch('/api/auth/setup-duress', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${token}`
      },
      body: JSON.stringify({ duressAuthKey: null })
    });
    
    const data = await response.json();
    if (response.ok) {
      showToast('Decoy vault disabled.', 'success');
      await checkDuressStatus();
    } else {
      showToast(data.error || 'Failed to disable decoy vault', 'error');
    }
  } catch (err) {
    console.error(err);
    showToast('Failed to disable decoy vault.', 'error');
  }
}

// Check if duress key is configured and update UI status
async function checkDuressStatus() {
  const token = sessionStorage.getItem('token');
  const duressStatusMsg = document.getElementById('duress-status-msg');
  const setupBtn = document.getElementById('setup-duress-btn');
  const disableBtn = document.getElementById('disable-duress-btn');
  const isDecoySession = sessionStorage.getItem('isDecoy') === 'true';
  
  if (!token || !duressStatusMsg) return;
  
  try {
    const response = await fetch('/api/auth/duress-status', {
      headers: { 'Authorization': `Bearer ${token}` }
    });
    
    if (response.ok) {
      const data = await response.json();
      if (data.enabled) {
        if (isDecoySession) {
          duressStatusMsg.innerHTML = '<span style="color: var(--warning);">Decoy Vault: Active (LoggedIn in Decoy Mode)</span>';
          setupBtn.disabled = true;
          disableBtn.style.display = 'none'; // Cannot disable while logged in as decoy
        } else {
          duressStatusMsg.innerHTML = '<span style="color: var(--success);">Decoy Vault: Configured (Armed)</span>';
          setupBtn.textContent = 'Update Decoy Password';
          setupBtn.disabled = false;
          disableBtn.style.display = 'inline-block';
        }
      } else {
        duressStatusMsg.innerHTML = '<span style="color: var(--text-muted);">Decoy Vault: Not Configured</span>';
        setupBtn.textContent = 'Enable Decoy Vault';
        setupBtn.disabled = false;
        disableBtn.style.display = 'none';
      }
    } else {
      duressStatusMsg.textContent = 'Decoy Vault: Status unavailable';
    }
  } catch (err) {
    console.error('Error checking duress status:', err);
    duressStatusMsg.textContent = 'Decoy Vault: Status check error';
  }
}

// Get combined sorted folder list
function getFolderList() {
  const itemFolders = vaultItems.map(item => item.folder).filter(f => !!f);
  const combined = new Set([...itemFolders, ...customFolders]);
  return Array.from(combined).sort((a, b) => a.localeCompare(b));
}

// Render dynamic folders in sidebar
function renderSidebarFolders() {
  const container = document.getElementById('sidebar-folders-list');
  if (!container) return;
  container.innerHTML = '';

  const folders = getFolderList();
  
  if (folders.length === 0) {
    container.innerHTML = `
      <div class="sidebar-empty-folders" style="padding: 8px 10px; font-size: 0.75rem; color: var(--text-muted); text-align: center;">
        No folders created.
      </div>
    `;
    return;
  }

  folders.forEach(folder => {
    // Count items in this folder
    const count = vaultItems.filter(item => item.folder === folder).length;
    
    // Create folder item
    const folderEl = document.createElement('a');
    folderEl.href = '#';
    folderEl.className = 'menu-item folder-item';
    if (activeCategory === `folder:${folder}`) {
      folderEl.classList.add('active');
    }
    folderEl.setAttribute('data-category', `folder:${folder}`);
    
    folderEl.addEventListener('click', (e) => {
      if (e.target.closest('.delete-folder-btn')) return;
      selectCategory(`folder:${folder}`, e);
    });

    const iconSvg = `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z"></path></svg>`;
    const nameSpan = document.createElement('span');
    nameSpan.className = 'folder-name-text';
    nameSpan.style.overflow = 'hidden';
    nameSpan.style.textOverflow = 'ellipsis';
    nameSpan.style.whiteSpace = 'nowrap';
    nameSpan.style.flex = '1';
    nameSpan.textContent = folder;

    const badgeSpan = document.createElement('span');
    badgeSpan.className = 'badge';
    badgeSpan.textContent = count;

    const deleteBtn = document.createElement('button');
    deleteBtn.className = 'delete-folder-btn';
    deleteBtn.title = 'Delete Folder';
    deleteBtn.innerHTML = `<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><line x1="18" y1="6" x2="6" y2="18"></line><line x1="6" y1="6" x2="18" y2="18"></line></svg>`;
    
    deleteBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      e.preventDefault();
      deleteFolder(folder);
    });

    folderEl.innerHTML = iconSvg;
    folderEl.appendChild(nameSpan);
    folderEl.appendChild(badgeSpan);
    folderEl.appendChild(deleteBtn);
    
    container.appendChild(folderEl);
  });
}

// Prompt folder creation modal
function promptCreateFolder(e) {
  if (e) {
    e.preventDefault();
    e.stopPropagation();
  }
  const modal = document.getElementById('folder-modal');
  const input = document.getElementById('folder-modal-input');
  if (!modal || !input) return;
  
  input.value = '';
  modal.style.display = 'flex';
  setTimeout(() => modal.classList.add('active'), 10);
  input.focus();
}

// Close folder modal
function closeFolderModal() {
  const modal = document.getElementById('folder-modal');
  if (!modal) return;
  modal.classList.remove('active');
  setTimeout(() => modal.style.display = 'none', 200);
}

// Submit folder creation
function submitCreateFolder() {
  const input = document.getElementById('folder-modal-input');
  if (!input) return;
  const folderName = input.value.trim();
  
  if (!folderName) {
    showToast('Folder name cannot be empty', 'error');
    return;
  }
  
  const allFolders = getFolderList();
  if (allFolders.some(f => f.toLowerCase() === folderName.toLowerCase())) {
    showToast('A folder with this name already exists', 'error');
    return;
  }
  
  customFolders.add(folderName);
  closeFolderModal();
  showToast(`Folder "${folderName}" created successfully!`, 'success');
  
  renderSidebarFolders();
  populateFolderSuggestions();
}

// Delete folder and clean up items
async function deleteFolder(folderName) {
  const itemsInFolder = vaultItems.filter(item => item.folder === folderName);

  if (itemsInFolder.length > 0) {
    if (!confirm(`Are you sure you want to delete the folder "${folderName}"? The ${itemsInFolder.length} items inside will NOT be deleted, but they will be moved to no folder (unassigned).`)) {
      return;
    }

    toggleCryptoOverlay(true, 'Updating items...');
    try {
      const token = sessionStorage.getItem('token');
      const cryptoKey = getSessionKeys()?.cryptoKey;
      if (!token || !cryptoKey) {
        lockVault();
        return;
      }

      for (const item of itemsInFolder) {
        const encryptedName = await encryptText(item.name, cryptoKey);
        const encryptedFolder = ''; // Clear folder
        const encryptedNotes = item.notes ? await encryptText(item.notes, cryptoKey) : '';

        const payload = {
          type: item.type,
          name: encryptedName,
          folder: encryptedFolder,
          favorite: item.favorite ? 1 : 0,
          notes: encryptedNotes,
          username: '',
          password: '',
          url: '',
          fields: '',
          file_name: null,
          file_type: null,
          file_data: null,
          password_history: null
        };

        if (item.type === 'login') {
          payload.username = item.username ? await encryptText(item.username, cryptoKey) : '';
          payload.password = item.password ? await encryptText(item.password, cryptoKey) : '';
          payload.url = item.url ? await encryptText(item.url, cryptoKey) : '';
          payload.fields = await encryptText(JSON.stringify({ 
            customFields: item.customFields || [], 
            totp: item.totp || '' 
          }), cryptoKey);
        } else if (item.type === 'card') {
          payload.username = item.cardholder ? await encryptText(item.cardholder, cryptoKey) : '';
          payload.password = item.cardNumber ? await encryptText(item.cardNumber, cryptoKey) : '';
          payload.url = item.expiration ? await encryptText(item.expiration, cryptoKey) : '';
          payload.fields = await encryptText(JSON.stringify({ cvv: item.cvv || '', customFields: item.customFields || [] }), cryptoKey);
        } else if (item.type === 'identity') {
          payload.fields = await encryptText(JSON.stringify({
            firstName: item.firstName || '',
            lastName: item.lastName || '',
            phone: item.phone || '',
            address: item.address || '',
            customFields: item.customFields || []
          }), cryptoKey);
        }

        if (item.fileName) {
          payload.file_name = await encryptText(item.fileName, cryptoKey);
          payload.file_type = await encryptText(item.fileType, cryptoKey);
          payload.file_data = item.fileData;
        }

        if (item.passwordHistory && item.passwordHistory.length > 0) {
          payload.password_history = await encryptText(JSON.stringify(item.passwordHistory), cryptoKey);
        }

        await fetch(`/api/items/${item.id}`, {
          method: 'PUT',
          headers: {
            'Content-Type': 'application/json',
            'Authorization': `Bearer ${token}`
          },
          body: JSON.stringify(payload)
        });
      }

      showToast(`Folder "${folderName}" deleted and items unassigned.`, 'success');
    } catch (err) {
      console.error('Failed to update items during folder deletion:', err);
      showToast('Failed to update some items while deleting folder.', 'error');
    } finally {
      toggleCryptoOverlay(false);
    }
  }

  customFolders.delete(folderName);
  
  if (activeCategory === `folder:${folderName}`) {
    selectCategory('all');
  } else {
    await loadItems();
  }
}

// Generate a masked email address using a random service provider
function generateMaskedEmail() {
  const usernameInput = document.getElementById('login-item-username');
  if (!usernameInput) return;
  
  const providers = ['relay.firefox.com', 'duck.com', 'icloud.com', 'mozmail.com'];
  const provider = providers[Math.floor(Math.random() * providers.length)];
  
  const randString = Math.random().toString(36).substring(2, 10);
  const siteName = document.getElementById('item-name').value.trim().toLowerCase().replace(/[^a-z0-9]/g, '');
  
  const prefix = siteName ? `${siteName}_mask_${randString}` : `mask_${randString}`;
  const maskedEmail = `${prefix}@${provider}`;
  
  usernameInput.value = maskedEmail;
  showToast('Masked email generated & inserted!', 'success');
}

// Copy TOTP verification code to clipboard
async function copyTOTP(secret, itemId) {
  const code = await generateTOTP(secret);
  if (code && code !== 'Error') {
    copyToClipboard(code, '2FA Code');
  } else {
    showToast('Failed to generate 2FA code', 'error');
  }
}

// Generate code and update display on the login drawer input
async function updateDrawerTOTP() {
  const secret = document.getElementById('login-item-totp').value.trim();
  const display = document.getElementById('drawer-totp-display');
  const codeVal = document.getElementById('drawer-totp-val');
  
  if (!secret) {
    display.style.display = 'none';
    return;
  }
  
  display.style.display = 'inline-flex';
  const code = await generateTOTP(secret);
  codeVal.textContent = code;
  
  const epoch = Math.floor(Date.now() / 1000);
  const secondsLeft = 30 - (epoch % 30);
  const timerEl = document.getElementById('drawer-totp-timer');
  if (timerEl) {
    timerEl.textContent = `${secondsLeft}s`;
  }
}

// Copy the TOTP code currently shown in the drawer
function copyDrawerTOTP() {
  const secret = document.getElementById('login-item-totp').value.trim();
  if (secret) {
    copyTOTP(secret);
  }
}

// Dynamic TOTP countdown and update loop (runs every 1 second)
setInterval(async () => {
  const epoch = Math.floor(Date.now() / 1000);
  const secondsLeft = 30 - (epoch % 30);
  
  // 1. Update visible item card badges
  const totpContainers = document.querySelectorAll('.totp-code-val');
  for (const container of totpContainers) {
    if (container.id === 'drawer-totp-val') continue; // Skip the drawer copy
    
    const itemId = container.getAttribute('data-item-id');
    const item = vaultItems.find(it => it.id === itemId);
    if (item && item.totp) {
      const currentCode = await generateTOTP(item.totp);
      container.textContent = currentCode;
      
      const timerLabel = document.getElementById(`totp-timer-${itemId}`);
      if (timerLabel) {
        timerLabel.textContent = `${secondsLeft}s`;
      }
    }
  }

  // 2. Update drawer display if open and visible
  const drawerDisplay = document.getElementById('drawer-totp-display');
  if (drawerDisplay && drawerDisplay.style.display !== 'none') {
    const secret = document.getElementById('login-item-totp').value.trim();
    if (secret) {
      const code = await generateTOTP(secret);
      const codeValEl = document.getElementById('drawer-totp-val');
      const timerEl = document.getElementById('drawer-totp-timer');
      if (codeValEl) codeValEl.textContent = code;
      if (timerEl) timerEl.textContent = `${secondsLeft}s`;
    }
  }
}, 1000);

// ==========================================================================
// One-Time Disposable Email Functions (Client-Side Direct to Mail.tm)
// ==========================================================================

let currentTempEmail = null; // { address, password, token, accountId }
let inboxPollInterval = null;

function showTempEmailPanel(e) {
  if (e) e.preventDefault();
  
  document.querySelectorAll('.menu-item').forEach(el => el.classList.remove('active'));
  document.querySelector('.menu-item[data-category="temp-email"]').classList.add('active');

  showPanel('temp-email-panel');
  
  // Load existing email or create one if none exists
  initTempEmailView();
}

// Initialize temp email view
function initTempEmailView() {
  const stored = localStorage.getItem('antigravity_temp_email');
  if (stored) {
    try {
      currentTempEmail = JSON.parse(stored);
      document.getElementById('temp-email-address').value = currentTempEmail.address;
      refreshTempInbox();
      startInboxPolling();
    } catch (e) {
      localStorage.removeItem('antigravity_temp_email');
      createNewTempEmail();
    }
  } else {
    createNewTempEmail();
  }
}

// Helper function to create temporary inbox using mail.tm
async function createTempEmailInbox() {
  // 1. Get active domain
  const domResponse = await fetch('https://api.mail.tm/domains');
  if (!domResponse.ok) throw new Error('Failed to fetch domains from mail.tm');
  const domData = await domResponse.json();
  const domains = domData['hydra:member'] || [];
  const activeDomains = domains.filter(d => d.isActive);
  if (activeDomains.length === 0) throw new Error('No active email domains available on mail.tm');
  const selectedDomain = activeDomains[0].domain;

  // 2. Generate random credentials
  const username = 'antigravity_' + Array.from(window.crypto.getRandomValues(new Uint8Array(6))).map(b => b.toString(16).padStart(2, '0')).join('');
  const emailAddress = `${username}@${selectedDomain}`;
  const password = Array.from(window.crypto.getRandomValues(new Uint8Array(12))).map(b => String.fromCharCode(33 + (b % 90))).join('').replace(/["'\\]/g, 'x'); // escape quotes/backslash for simplicity

  // 3. Register account
  const createResponse = await fetch('https://api.mail.tm/accounts', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ address: emailAddress, password: password })
  });
  if (!createResponse.ok) {
    const errText = await createResponse.text();
    console.error('mail.tm account creation failed:', errText);
    throw new Error('Failed to create account on mail.tm');
  }
  const createData = await createResponse.json();
  const accountId = createData.id;

  // 4. Retrieve authorization token
  const tokenResponse = await fetch('https://api.mail.tm/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ address: emailAddress, password: password })
  });
  if (!tokenResponse.ok) throw new Error('Failed to retrieve token from mail.tm');
  const tokenData = await tokenResponse.json();
  const token = tokenData.token;

  return {
    address: emailAddress,
    password: password,
    token: token,
    accountId: accountId
  };
}

// Generate new temp email
async function createNewTempEmail() {
  stopInboxPolling();
  const addressInput = document.getElementById('temp-email-address');
  if (addressInput) addressInput.value = 'Generating email...';
  
  const listContainer = document.getElementById('temp-email-list-container');
  if (listContainer) listContainer.innerHTML = '';
  
  const emptyEl = document.getElementById('temp-email-empty');
  if (emptyEl) emptyEl.style.display = 'flex';
  
  const statusEl = document.getElementById('inbox-status-text');
  if (statusEl) statusEl.textContent = 'Generating inbox...';

  try {
    const data = await createTempEmailInbox();
    currentTempEmail = data;
    localStorage.setItem('antigravity_temp_email', JSON.stringify(data));
    
    if (addressInput) addressInput.value = data.address;
    showToast('New temporary email generated!', 'success');
    refreshTempInbox();
    startInboxPolling();
  } catch (error) {
    console.error('Error generating temp email:', error);
    if (addressInput) addressInput.value = 'Error generating email. Try again.';
    if (statusEl) statusEl.textContent = 'Error creating inbox.';
    showToast('Error generating temporary email', 'error');
  }
}

// Copy Temp Email Address
function copyTempEmailAddress() {
  const addressInput = document.getElementById('temp-email-address');
  if (addressInput && addressInput.value && !addressInput.value.startsWith('Generating') && !addressInput.value.startsWith('Error')) {
    navigator.clipboard.writeText(addressInput.value);
    showToast('Temp email copied to clipboard!', 'success');
  }
}

// Refresh Inbox
async function refreshTempInbox() {
  if (!currentTempEmail || !currentTempEmail.token) return;

  const refreshBtn = document.getElementById('btn-refresh-temp-email');
  if (refreshBtn) refreshBtn.classList.add('loading');

  const statusText = document.getElementById('inbox-status-text');
  if (statusText) statusText.textContent = 'Checking for messages...';

  try {
    const response = await fetch('https://api.mail.tm/messages', {
      headers: {
        'Authorization': `Bearer ${currentTempEmail.token}`
      }
    });

    if (!response.ok) {
      throw new Error('Failed to fetch messages');
    }

    const data = await response.json();
    const messages = data['hydra:member'] || [];
    renderTempMessages(messages);
  } catch (error) {
    console.error('Error fetching temp emails:', error);
    if (statusText) statusText.textContent = 'Failed to check messages.';
  } finally {
    if (refreshBtn) refreshBtn.classList.remove('loading');
  }
}

// Polling for inbox
function startInboxPolling() {
  stopInboxPolling();
  inboxPollInterval = setInterval(refreshTempInbox, 10000);
}

function stopInboxPolling() {
  if (inboxPollInterval) {
    clearInterval(inboxPollInterval);
    inboxPollInterval = null;
  }
}

// Render Messages
function renderTempMessages(messages) {
  const listContainer = document.getElementById('temp-email-list-container');
  const emptyState = document.getElementById('temp-email-empty');
  const statusText = document.getElementById('inbox-status-text');

  if (!listContainer) return;
  listContainer.innerHTML = '';

  if (!messages || messages.length === 0) {
    if (emptyState) emptyState.style.display = 'flex';
    if (statusText) statusText.textContent = 'Inbox is empty. Auto-checking...';
    return;
  }

  if (emptyState) emptyState.style.display = 'none';
  if (statusText) statusText.textContent = `Last updated: ${new Date().toLocaleTimeString()} (${messages.length} messages)`;

  messages.forEach(msg => {
    const item = document.createElement('div');
    item.className = 'temp-email-item';
    item.onclick = () => viewTempEmail(msg.id);

    const dateStr = msg.createdAt ? new Date(msg.createdAt).toLocaleString() : 'Just now';

    item.innerHTML = `
      <div class="email-item-info">
        <span class="email-item-subject">${escapeHTML(msg.subject || '(No Subject)')}</span>
        <span class="email-item-from">From: ${escapeHTML(msg.from.address)}</span>
      </div>
      <div class="email-item-meta">
        <span>${dateStr}</span>
        <div class="email-item-actions">
          <button type="button" class="icon-btn delete-email-btn" onclick="deleteTempEmail('${msg.id}', event)" title="Delete Email">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="var(--danger)" stroke-width="2"><line x1="18" y1="6" x2="6" y2="18"></line><line x1="6" y1="6" x2="18" y2="18"></line></svg>
          </button>
        </div>
      </div>
    `;
    listContainer.appendChild(item);
  });
}

// View Email Details in modal
let currentlyViewingEmailId = null;

async function viewTempEmail(id) {
  if (!currentTempEmail || !currentTempEmail.token) return;

  currentlyViewingEmailId = id;
  const modal = document.getElementById('email-modal');
  const subjectEl = document.getElementById('email-view-subject');
  const fromEl = document.getElementById('email-view-from');
  const dateEl = document.getElementById('email-view-date');
  const iframe = document.getElementById('email-view-iframe');

  if (subjectEl) subjectEl.textContent = 'Loading email...';
  if (fromEl) fromEl.textContent = '';
  if (dateEl) dateEl.textContent = '';
  if (iframe) iframe.srcdoc = '';

  if (modal) modal.style.display = 'flex';

  try {
    const response = await fetch(`https://api.mail.tm/messages/${id}`, {
      headers: {
        'Authorization': `Bearer ${currentTempEmail.token}`
      }
    });

    if (!response.ok) {
      throw new Error('Failed to fetch email details');
    }

    const data = await response.json();
    if (subjectEl) subjectEl.textContent = data.subject || '(No Subject)';
    if (fromEl) fromEl.textContent = `${data.from.name || ''} <${data.from.address}>`;
    if (dateEl) dateEl.textContent = new Date(data.createdAt).toLocaleString();

    let emailBody = data.html ? data.html[0] : (data.text || '');
    
    if (iframe) {
      iframe.srcdoc = `
        <!DOCTYPE html>
        <html>
        <head>
          <style>
            body {
              font-family: sans-serif;
              color: #333;
              line-height: 1.5;
              padding: 15px;
              margin: 0;
              background: #fff;
            }
            a { color: #4f46e5; }
          </style>
        </head>
        <body>
          ${emailBody}
        </body>
        </html>
      `;
    }
  } catch (error) {
    console.error('Error fetching email details:', error);
    if (subjectEl) subjectEl.textContent = 'Error loading email';
  }
}

function closeEmailModal() {
  const modal = document.getElementById('email-modal');
  if (modal) modal.style.display = 'none';
  currentlyViewingEmailId = null;
}

// Delete Email
async function deleteTempEmail(id, event) {
  if (event) event.stopPropagation();
  if (!currentTempEmail || !currentTempEmail.token) return;

  if (!confirm('Are you sure you want to delete this email?')) return;

  try {
    const response = await fetch(`https://api.mail.tm/messages/${id}`, {
      method: 'DELETE',
      headers: {
        'Authorization': `Bearer ${currentTempEmail.token}`
      }
    });

    if (!response.ok) {
      throw new Error('Failed to delete email');
    }

    showToast('Email deleted successfully', 'success');
    refreshTempInbox();
  } catch (error) {
    console.error('Error deleting temp email:', error);
    showToast('Error deleting email', 'error');
  }
}

async function deleteViewingEmail() {
  if (currentlyViewingEmailId) {
    const id = currentlyViewingEmailId;
    closeEmailModal();
    try {
      const response = await fetch(`https://api.mail.tm/messages/${id}`, {
        method: 'DELETE',
        headers: {
          'Authorization': `Bearer ${currentTempEmail.token}`
        }
      });

      if (!response.ok) {
        throw new Error('Failed to delete email');
      }

      showToast('Email deleted successfully', 'success');
      refreshTempInbox();
    } catch (error) {
      console.error('Error deleting temp email:', error);
      showToast('Error deleting email', 'error');
    }
  }
}

// Generate temp email directly from credentials form and auto-store it
async function generateOneTimeEmailForField() {
  const usernameInput = document.getElementById('login-item-username');
  if (!usernameInput) return;

  usernameInput.value = 'Generating temp email...';
  showToast('Creating real temporary inbox...', 'info');

  try {
    const data = await createTempEmailInbox();
    usernameInput.value = data.address;
    
    currentTempEmail = data;
    localStorage.setItem('antigravity_temp_email', JSON.stringify(data));
    
    showToast('Temp email generated & inserted! Go to "One-Time Email" to read verification messages.', 'success');
  } catch (error) {
    console.error('Error generating field temp email:', error);
    usernameInput.value = '';
    showToast('Error generating temp email', 'error');
  }
}


