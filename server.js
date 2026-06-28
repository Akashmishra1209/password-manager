import express from 'express';
import { DatabaseSync } from 'node:sqlite';
import crypto from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import fs from 'node:fs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const PORT = process.env.PORT || 3000;

// Enable JSON parser
app.use(express.json({ limit: '10mb' }));

// Serve static frontend files with cache-busting headers
app.use(express.static(path.join(__dirname, 'public'), {
  etag: false,
  maxAge: 0,
  setHeaders: (res) => {
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
    res.setHeader('Pragma', 'no-cache');
    res.setHeader('Expires', '0');
  }
}));

// Initialize SQLite database
const db = new DatabaseSync('passwords.db');

// Create tables
db.exec(`
  CREATE TABLE IF NOT EXISTS users (
    id TEXT PRIMARY KEY,
    username TEXT UNIQUE NOT NULL,
    salt TEXT NOT NULL,
    auth_hash TEXT NOT NULL,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
  );
`);

db.exec(`
  CREATE TABLE IF NOT EXISTS items (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    type TEXT NOT NULL,
    name TEXT NOT NULL,
    username TEXT,
    password TEXT,
    url TEXT,
    notes TEXT,
    fields TEXT,
    favorite INTEGER DEFAULT 0,
    folder TEXT,
    file_name TEXT,
    file_type TEXT,
    file_data TEXT,
    password_history TEXT,
    last_modified DATETIME DEFAULT CURRENT_TIMESTAMP,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY(user_id) REFERENCES users(id) ON DELETE CASCADE
  );
`);

db.exec(`
  CREATE TABLE IF NOT EXISTS system_settings (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL
  );
`);

db.exec(`
  CREATE TABLE IF NOT EXISTS system_logs (
    id TEXT PRIMARY KEY,
    action TEXT NOT NULL,
    details TEXT,
    timestamp DATETIME DEFAULT CURRENT_TIMESTAMP
  );
`);

// Run migrations for existing DB to add new columns if they do not exist
try { db.exec("ALTER TABLE items ADD COLUMN file_name TEXT;"); } catch(e){}
try { db.exec("ALTER TABLE items ADD COLUMN file_type TEXT;"); } catch(e){}
try { db.exec("ALTER TABLE items ADD COLUMN file_data TEXT;"); } catch(e){}
try { db.exec("ALTER TABLE items ADD COLUMN password_history TEXT;"); } catch(e){}
try { db.exec("ALTER TABLE users ADD COLUMN duress_hash TEXT;"); } catch(e){}
try { db.exec("ALTER TABLE items ADD COLUMN is_decoy INTEGER DEFAULT 0;"); } catch(e){}
try { db.exec("ALTER TABLE users ADD COLUMN is_admin INTEGER DEFAULT 0;"); } catch(e){}
try { db.exec("ALTER TABLE users ADD COLUMN is_suspended INTEGER DEFAULT 0;"); } catch(e){}

// Insert default settings if they don't exist
try {
  db.prepare("INSERT OR IGNORE INTO system_settings (key, value) VALUES ('allow_registration', 'true')").run();
  db.prepare("INSERT OR IGNORE INTO system_settings (key, value) VALUES ('session_timeout', '1440')").run();
  db.prepare("INSERT OR IGNORE INTO system_settings (key, value) VALUES ('max_upload_size', '3')").run();
  db.prepare("INSERT OR IGNORE INTO system_settings (key, value) VALUES ('app_name', 'Antigravity Vault')").run();
  db.prepare("INSERT OR IGNORE INTO system_settings (key, value) VALUES ('app_theme', 'zinc')").run();
  db.prepare("INSERT OR IGNORE INTO system_settings (key, value) VALUES ('min_password_length', '8')").run();
  db.prepare("INSERT OR IGNORE INTO system_settings (key, value) VALUES ('announcement_banner', '')").run();
  db.prepare("INSERT OR IGNORE INTO system_settings (key, value) VALUES ('announcement_type', 'none')").run();
} catch (e) {
  console.error('Failed to initialize settings:', e);
}

// Log admin action helper
function logAdminAction(action, details) {
  try {
    const logId = crypto.randomUUID();
    db.prepare('INSERT INTO system_logs (id, action, details) VALUES (?, ?, ?)').run(logId, action, details);
  } catch (err) {
    console.error('Failed to write admin action log:', err);
  }
}

// In-memory sessions store (token -> { userId, username, expiresAt })
const sessions = new Map();

// Helper to get session timeout
function getSessionTimeout() {
  try {
    const row = db.prepare("SELECT value FROM system_settings WHERE key = 'session_timeout'").get();
    if (row && row.value) {
      return parseInt(row.value, 10) * 60 * 1000;
    }
  } catch (e) {}
  return 1440 * 60 * 1000; // default 1440 mins (24 hours)
}

// Middleware for authentication
function authenticate(req, res, next) {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return res.status(401).json({ error: 'Unauthorized: Missing token' });
  }

  const token = authHeader.split(' ')[1];
  const session = sessions.get(token);

  if (!session) {
    return res.status(401).json({ error: 'Unauthorized: Invalid session' });
  }

  if (Date.now() > session.expiresAt) {
    sessions.delete(token);
    return res.status(401).json({ error: 'Unauthorized: Session expired' });
  }

  // Refresh session expiration on active request
  session.expiresAt = Date.now() + getSessionTimeout();
  req.user = session;
  next();
}

// Middleware to require admin access
function requireAdmin(req, res, next) {
  if (!req.user || !req.user.isAdmin) {
    return res.status(403).json({ error: 'Forbidden: Admin access required' });
  }
  next();
}

// Middleware to prevent admin vault access
function preventAdmin(req, res, next) {
  if (req.user && req.user.isAdmin) {
    return res.status(403).json({ error: 'Administrators do not have vault accounts.' });
  }
  next();
}

// Server-side hashing for the client's AuthKey before DB storage
function hashAuthKey(authKey, userSalt) {
  // Use Node.js native scrypt (memory-hard, resistant to GPU attacks)
  // Combine user salt + a fixed server pepper for additional security
  const pepper = 'antigravity-secure-pepper-2026';
  const saltCombined = userSalt + pepper;
  const hash = crypto.scryptSync(authKey, saltCombined, 64, { N: 16384, r: 8, p: 1 });
  return hash.toString('hex');
}

// Server-side hashing for admin plaintext passwords
function hashAdminPassword(password, salt) {
  const pepper = 'antigravity-admin-pepper-2026';
  const saltCombined = salt + pepper;
  const hash = crypto.scryptSync(password, saltCombined, 64, { N: 16384, r: 8, p: 1 });
  return hash.toString('hex');
}

// Routes
// 0. Serve standalone Admin Page
app.get('/admin', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'admin.html'));
});
// 1. Get salt for login (prevents sending master password or exposing if user exists easily)
app.get('/api/auth/salt', (req, res) => {
  const { username } = req.query;
  if (!username) {
    return res.status(400).json({ error: 'Username is required' });
  }

  const cleanUsername = username.trim().toLowerCase();
  
  try {
    const stmt = db.prepare('SELECT salt FROM users WHERE username = ?');
    const user = stmt.get(cleanUsername);

    if (user) {
      return res.json({ salt: user.salt });
    } else {
      // Generate a deterministic fake salt to prevent username enumeration timing attacks
      const fakeSalt = crypto.createHash('sha256').update(cleanUsername + 'fake-salt-salt').digest('hex').substring(0, 32);
      return res.json({ salt: fakeSalt });
    }
  } catch (error) {
    console.error('Error fetching salt:', error);
    return res.status(500).json({ error: 'Server error' });
  }
});

// 2. Register
app.post('/api/auth/register', (req, res) => {
  const { username, salt, authKey } = req.body;

  if (!username || !salt || !authKey) {
    return res.status(400).json({ error: 'Missing username, salt, or authKey' });
  }

  const cleanUsername = username.trim().toLowerCase();
  if (cleanUsername.length < 3) {
    return res.status(400).json({ error: 'Username must be at least 3 characters long' });
  }

  try {
    // Check if registration is allowed
    const registrationSetting = db.prepare("SELECT value FROM system_settings WHERE key = 'allow_registration'").get();
    if (registrationSetting && registrationSetting.value === 'false') {
      return res.status(403).json({ error: 'Registration is currently disabled by the administrator' });
    }

    // Check if user already exists
    const checkStmt = db.prepare('SELECT id FROM users WHERE username = ?');
    const existing = checkStmt.get(cleanUsername);

    if (existing) {
      return res.status(400).json({ error: 'Username is already taken' });
    }

    const userId = crypto.randomUUID();
    const authHash = hashAuthKey(authKey, salt);

    const insertStmt = db.prepare('INSERT INTO users (id, username, salt, auth_hash, is_admin) VALUES (?, ?, ?, ?, 0)');
    insertStmt.run(userId, cleanUsername, salt, authHash);

    return res.status(201).json({ message: 'User registered successfully' });
  } catch (error) {
    console.error('Registration error:', error);
    return res.status(500).json({ error: 'Internal server error' });
  }
});

// 3. Login
app.post('/api/auth/login', (req, res) => {
  const { username, authKey } = req.body;

  if (!username || !authKey) {
    return res.status(400).json({ error: 'Missing username or authKey' });
  }

  const cleanUsername = username.trim().toLowerCase();

  try {
    const stmt = db.prepare('SELECT id, salt, auth_hash, duress_hash, is_admin, is_suspended FROM users WHERE username = ?');
    const user = stmt.get(cleanUsername);

    if (!user) {
      return res.status(401).json({ error: 'Invalid username or password' });
    }

    if (user.is_suspended === 1) {
      return res.status(403).json({ error: 'Your account has been suspended by the administrator.' });
    }

    if (user.is_admin === 1) {
      return res.status(401).json({ error: 'Administrators must log in via the administrator panel.' });
    }

    const calculatedHash = hashAuthKey(authKey, user.salt);
    
    let isMatch = false;
    let isDecoy = false;

    // 1. Verify primary auth hash
    const isPrimaryMatch = crypto.timingSafeEqual(
      Buffer.from(user.auth_hash, 'hex'),
      Buffer.from(calculatedHash, 'hex')
    );

    if (isPrimaryMatch) {
      isMatch = true;
      isDecoy = false;
    }
    // 2. Verify duress auth hash if configured
    else if (user.duress_hash) {
      const isDuressMatch = crypto.timingSafeEqual(
        Buffer.from(user.duress_hash, 'hex'),
        Buffer.from(calculatedHash, 'hex')
      );
      if (isDuressMatch) {
        isMatch = true;
        isDecoy = true;
      }
    }

    if (!isMatch) {
      return res.status(401).json({ error: 'Invalid username or password' });
    }

    // Login successful - Create Session
    const sessionToken = crypto.randomBytes(32).toString('hex');
    sessions.set(sessionToken, {
      userId: user.id,
      username: cleanUsername,
      isDecoy: isDecoy,
      isAdmin: user.is_admin === 1,
      expiresAt: Date.now() + getSessionTimeout()
    });

    return res.json({
      message: 'Login successful',
      token: sessionToken,
      username: cleanUsername,
      isDecoy: isDecoy,
      isAdmin: user.is_admin === 1
    });
  } catch (error) {
    console.error('Login error:', error);
    return res.status(500).json({ error: 'Internal server error' });
  }
});

// 4. Logout
app.post('/api/auth/logout', authenticate, (req, res) => {
  const authHeader = req.headers.authorization;
  const token = authHeader.split(' ')[1];
  sessions.delete(token);
  return res.json({ message: 'Logged out successfully' });
});

// 5. Get items
app.get('/api/items', authenticate, preventAdmin, (req, res) => {
  try {
    const isDecoyVal = req.user.isDecoy ? 1 : 0;
    const stmt = db.prepare('SELECT id, type, name, username, password, url, notes, fields, favorite, folder, file_name, file_type, file_data, password_history, last_modified, created_at FROM items WHERE user_id = ? AND is_decoy = ?');
    const items = stmt.all(req.user.userId, isDecoyVal);
    return res.json(items);
  } catch (error) {
    console.error('Error fetching items:', error);
    return res.status(500).json({ error: 'Internal server error' });
  }
});

// 6. Create item
app.post('/api/items', authenticate, preventAdmin, (req, res) => {
  const { type, name, username, password, url, notes, fields, favorite, folder, file_name, file_type, file_data, password_history } = req.body;

  if (!type || !name) {
    return res.status(400).json({ error: 'Type and encrypted Name are required' });
  }

  if (file_data) {
    try {
      const maxUploadSizeSetting = db.prepare("SELECT value FROM system_settings WHERE key = 'max_upload_size'").get();
      const maxMB = maxUploadSizeSetting ? parseInt(maxUploadSizeSetting.value, 10) : 3;
      const fileBytes = Math.round((file_data.length * 3) / 4);
      if (fileBytes > maxMB * 1024 * 1024) {
        return res.status(400).json({ error: `File attachment exceeds the maximum limit of ${maxMB}MB` });
      }
    } catch(e) {}
  }

  try {
    const itemId = crypto.randomUUID();
    const isFavorite = favorite ? 1 : 0;
    const isDecoyVal = req.user.isDecoy ? 1 : 0;

    const stmt = db.prepare(`
      INSERT INTO items (id, user_id, type, name, username, password, url, notes, fields, favorite, folder, file_name, file_type, file_data, password_history, is_decoy)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);

    stmt.run(
      itemId,
      req.user.userId,
      type,
      name,
      username || null,
      password || null,
      url || null,
      notes || null,
      fields || null,
      isFavorite,
      folder || null,
      file_name || null,
      file_type || null,
      file_data || null,
      password_history || null,
      isDecoyVal
    );

    return res.status(201).json({
      message: 'Item created successfully',
      id: itemId
    });
  } catch (error) {
    console.error('Error creating item:', error);
    return res.status(500).json({ error: 'Internal server error' });
  }
});

// 7. Update item
app.put('/api/items/:id', authenticate, preventAdmin, (req, res) => {
  const { id } = req.params;
  const { type, name, username, password, url, notes, fields, favorite, folder, file_name, file_type, file_data, password_history } = req.body;

  if (!type || !name) {
    return res.status(400).json({ error: 'Type and encrypted Name are required' });
  }

  if (file_data) {
    try {
      const maxUploadSizeSetting = db.prepare("SELECT value FROM system_settings WHERE key = 'max_upload_size'").get();
      const maxMB = maxUploadSizeSetting ? parseInt(maxUploadSizeSetting.value, 10) : 3;
      const fileBytes = Math.round((file_data.length * 3) / 4);
      if (fileBytes > maxMB * 1024 * 1024) {
        return res.status(400).json({ error: `File attachment exceeds the maximum limit of ${maxMB}MB` });
      }
    } catch(e) {}
  }

  try {
    const isDecoyVal = req.user.isDecoy ? 1 : 0;
    // Verify ownership and partition
    const checkStmt = db.prepare('SELECT user_id, is_decoy FROM items WHERE id = ?');
    const item = checkStmt.get(id);

    if (!item) {
      return res.status(404).json({ error: 'Item not found' });
    }

    if (item.user_id !== req.user.userId || item.is_decoy !== isDecoyVal) {
      return res.status(403).json({ error: 'Forbidden: Access denied' });
    }

    const isFavorite = favorite ? 1 : 0;
    const now = new Date().toISOString();

    const stmt = db.prepare(`
      UPDATE items 
      SET type = ?, name = ?, username = ?, password = ?, url = ?, notes = ?, fields = ?, favorite = ?, folder = ?, file_name = ?, file_type = ?, file_data = ?, password_history = ?, last_modified = ?
      WHERE id = ? AND user_id = ? AND is_decoy = ?
    `);

    stmt.run(
      type,
      name,
      username || null,
      password || null,
      url || null,
      notes || null,
      fields || null,
      isFavorite,
      folder || null,
      file_name || null,
      file_type || null,
      file_data || null,
      password_history || null,
      now,
      id,
      req.user.userId,
      isDecoyVal
    );

    return res.json({ message: 'Item updated successfully' });
  } catch (error) {
    console.error('Error updating item:', error);
    return res.status(500).json({ error: 'Internal server error' });
  }
});

// 8. Delete item
app.delete('/api/items/:id', authenticate, preventAdmin, (req, res) => {
  const { id } = req.params;

  try {
    const isDecoyVal = req.user.isDecoy ? 1 : 0;
    // Verify ownership and partition
    const checkStmt = db.prepare('SELECT user_id, is_decoy FROM items WHERE id = ?');
    const item = checkStmt.get(id);

    if (!item) {
      return res.status(404).json({ error: 'Item not found' });
    }

    if (item.user_id !== req.user.userId || item.is_decoy !== isDecoyVal) {
      return res.status(403).json({ error: 'Forbidden: Access denied' });
    }

    const stmt = db.prepare('DELETE FROM items WHERE id = ? AND user_id = ? AND is_decoy = ?');
    stmt.run(id, req.user.userId, isDecoyVal);

    return res.json({ message: 'Item deleted successfully' });
  } catch (error) {
    console.error('Error deleting item:', error);
    return res.status(500).json({ error: 'Internal server error' });
  }
});

// 9. Setup or disable Decoy / Duress Password
app.post('/api/auth/setup-duress', authenticate, preventAdmin, (req, res) => {
  const { duressAuthKey } = req.body;
  
  try {
    if (duressAuthKey === null) {
      // Disable decoy vault
      const stmt = db.prepare('UPDATE users SET duress_hash = NULL WHERE id = ?');
      stmt.run(req.user.userId);
      return res.json({ message: 'Decoy vault disabled successfully' });
    }

    // Encrypt the duress auth key using the same user salt
    const stmtSalt = db.prepare('SELECT salt FROM users WHERE id = ?');
    const user = stmtSalt.get(req.user.userId);
    
    if (!user) {
      return res.status(404).json({ error: 'User not found' });
    }

    const duressHash = hashAuthKey(duressAuthKey, user.salt);

    const stmtUpdate = db.prepare('UPDATE users SET duress_hash = ? WHERE id = ?');
    stmtUpdate.run(duressHash, req.user.userId);

    return res.json({ message: 'Decoy vault configured successfully' });
  } catch (error) {
    console.error('Setup duress error:', error);
    return res.status(500).json({ error: 'Internal server error' });
  }
});

// 10. Get Decoy Status
app.get('/api/auth/duress-status', authenticate, preventAdmin, (req, res) => {
  try {
    const stmt = db.prepare('SELECT duress_hash FROM users WHERE id = ?');
    const user = stmt.get(req.user.userId);
    return res.json({ enabled: user && user.duress_hash !== null });
  } catch (error) {
    return res.status(500).json({ error: 'Internal server error' });
  }
});

// 11. Temporary Email Proxy using mail.tm
app.get('/api/temp-email/domains', async (req, res) => {
  try {
    const response = await fetch('https://api.mail.tm/domains');
    if (!response.ok) {
      return res.status(response.status).json({ error: 'Failed to fetch domains from mail.tm' });
    }
    const data = await response.json();
    return res.json(data);
  } catch (error) {
    console.error('Temp email domains error:', error);
    return res.status(500).json({ error: 'Internal server error' });
  }
});

app.post('/api/temp-email/create', async (req, res) => {
  try {
    // 1. Get domains
    const domResponse = await fetch('https://api.mail.tm/domains');
    if (!domResponse.ok) {
      return res.status(domResponse.status).json({ error: 'Failed to fetch domains from mail.tm' });
    }
    const domData = await domResponse.json();
    const domains = domData['hydra:member'] || [];
    const activeDomains = domains.filter(d => d.isActive);
    if (activeDomains.length === 0) {
      return res.status(500).json({ error: 'No active email domains available' });
    }
    
    const selectedDomain = activeDomains[0].domain;
    
    // 2. Generate random address and password
    const username = 'antigravity_' + crypto.randomBytes(6).toString('hex');
    const emailAddress = `${username}@${selectedDomain}`;
    const password = crypto.randomBytes(12).toString('base64');
    
    // 3. Create account
    const createResponse = await fetch('https://api.mail.tm/accounts', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ address: emailAddress, password: password })
    });
    
    if (!createResponse.ok) {
      const errText = await createResponse.text();
      console.error('mail.tm account creation failed:', errText);
      return res.status(createResponse.status).json({ error: 'Failed to create temp email account' });
    }
    
    // 4. Get token
    const tokenResponse = await fetch('https://api.mail.tm/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ address: emailAddress, password: password })
    });
    
    if (!tokenResponse.ok) {
      return res.status(tokenResponse.status).json({ error: 'Failed to get temp email token' });
    }
    
    const tokenData = await tokenResponse.json();
    
    return res.json({
      address: emailAddress,
      password: password,
      token: tokenData.token,
      accountId: tokenData.id
    });
  } catch (error) {
    console.error('Temp email create error:', error);
    return res.status(500).json({ error: 'Internal server error' });
  }
});

app.get('/api/temp-email/messages', async (req, res) => {
  const mailToken = req.headers['x-temp-email-token'];
  if (!mailToken) {
    return res.status(400).json({ error: 'Missing temp email token' });
  }
  
  try {
    const response = await fetch('https://api.mail.tm/messages', {
      headers: {
        'Authorization': `Bearer ${mailToken}`
      }
    });
    
    if (!response.ok) {
      return res.status(response.status).json({ error: 'Failed to fetch messages' });
    }
    
    const data = await response.json();
    return res.json(data['hydra:member'] || []);
  } catch (error) {
    console.error('Temp email messages error:', error);
    return res.status(500).json({ error: 'Internal server error' });
  }
});

app.get('/api/temp-email/messages/:id', async (req, res) => {
  const { id } = req.params;
  const mailToken = req.headers['x-temp-email-token'];
  if (!mailToken) {
    return res.status(400).json({ error: 'Missing temp email token' });
  }
  
  try {
    const response = await fetch(`https://api.mail.tm/messages/${id}`, {
      headers: {
        'Authorization': `Bearer ${mailToken}`
      }
    });
    
    if (!response.ok) {
      return res.status(response.status).json({ error: 'Failed to fetch message details' });
    }
    
    const data = await response.json();
    return res.json(data);
  } catch (error) {
    console.error('Temp email message view error:', error);
    return res.status(500).json({ error: 'Internal server error' });
  }
});

app.delete('/api/temp-email/messages/:id', async (req, res) => {
  const { id } = req.params;
  const mailToken = req.headers['x-temp-email-token'];
  if (!mailToken) {
    return res.status(400).json({ error: 'Missing temp email token' });
  }
  
  try {
    const response = await fetch(`https://api.mail.tm/messages/${id}`, {
      method: 'DELETE',
      headers: {
        'Authorization': `Bearer ${mailToken}`
      }
    });
    
    if (!response.ok) {
      return res.status(response.status).json({ error: 'Failed to delete message' });
    }
    
    return res.json({ success: true });
  } catch (error) {
    console.error('Temp email message delete error:', error);
    return res.status(500).json({ error: 'Internal server error' });
  }
});

// Check if master admin setup is required
app.get('/api/admin/check-setup', (req, res) => {
  try {
    const row = db.prepare('SELECT COUNT(*) as count FROM users WHERE is_admin = 1').get();
    return res.json({ setupRequired: row.count === 0 });
  } catch (error) {
    console.error('Check setup error:', error);
    return res.status(500).json({ error: 'Server error' });
  }
});

// Setup master admin account (only allowed when no admins exist)
app.post('/api/admin/register', (req, res) => {
  const { username, password } = req.body;
  if (!username || !password) {
    return res.status(400).json({ error: 'Missing username or password' });
  }
  const cleanUsername = username.trim().toLowerCase();
  if (cleanUsername.length < 3 || password.length < 8) {
    return res.status(400).json({ error: 'Invalid username or password length' });
  }

  try {
    const adminCount = db.prepare('SELECT COUNT(*) as count FROM users WHERE is_admin = 1').get().count;
    if (adminCount > 0) {
      return res.status(403).json({ error: 'Master administrator already exists. Please log in.' });
    }

    const existing = db.prepare('SELECT id FROM users WHERE username = ?').get(cleanUsername);
    if (existing) {
      return res.status(400).json({ error: 'Username is already taken' });
    }

    const salt = crypto.randomBytes(16).toString('hex');
    const authHash = hashAdminPassword(password, salt);
    const userId = crypto.randomUUID();

    db.prepare('INSERT INTO users (id, username, salt, auth_hash, is_admin) VALUES (?, ?, ?, ?, 1)').run(userId, cleanUsername, salt, authHash);

    return res.status(201).json({ message: 'Master Administrator created successfully' });
  } catch (error) {
    console.error('Admin setup error:', error);
    return res.status(500).json({ error: 'Internal server error' });
  }
});

// Admin sign in
app.post('/api/admin/login', (req, res) => {
  const { username, password } = req.body;
  if (!username || !password) {
    return res.status(400).json({ error: 'Missing username or password' });
  }

  const cleanUsername = username.trim().toLowerCase();

  try {
    const user = db.prepare('SELECT id, salt, auth_hash, is_admin FROM users WHERE username = ?').get(cleanUsername);
    if (!user || user.is_admin !== 1) {
      return res.status(401).json({ error: 'Invalid admin credentials' });
    }

    const calculatedHash = hashAdminPassword(password, user.salt);
    const isMatch = crypto.timingSafeEqual(
      Buffer.from(user.auth_hash, 'hex'),
      Buffer.from(calculatedHash, 'hex')
    );

    if (!isMatch) {
      return res.status(401).json({ error: 'Invalid admin credentials' });
    }

    // Create session
    const sessionToken = crypto.randomBytes(32).toString('hex');
    sessions.set(sessionToken, {
      userId: user.id,
      username: cleanUsername,
      isAdmin: true,
      expiresAt: Date.now() + getSessionTimeout()
    });

    logAdminAction('ADMIN_LOGIN', `Administrator ${cleanUsername} logged in`);

    return res.json({
      message: 'Admin login successful',
      token: sessionToken,
      username: cleanUsername
    });
  } catch (error) {
    console.error('Admin login error:', error);
    return res.status(500).json({ error: 'Internal server error' });
  }
});

// Create additional administrator account (logged-in admin only)
app.post('/api/admin/create-admin', authenticate, requireAdmin, (req, res) => {
  const { username, password } = req.body;
  if (!username || !password) {
    return res.status(400).json({ error: 'Missing username or password' });
  }
  const cleanUsername = username.trim().toLowerCase();
  if (cleanUsername.length < 3 || password.length < 8) {
    return res.status(400).json({ error: 'Invalid username or password length' });
  }

  try {
    const existing = db.prepare('SELECT id FROM users WHERE username = ?').get(cleanUsername);
    if (existing) {
      return res.status(400).json({ error: 'Username is already taken' });
    }

    const salt = crypto.randomBytes(16).toString('hex');
    const authHash = hashAdminPassword(password, salt);
    const userId = crypto.randomUUID();

    db.prepare('INSERT INTO users (id, username, salt, auth_hash, is_admin) VALUES (?, ?, ?, ?, 1)').run(userId, cleanUsername, salt, authHash);

    logAdminAction('CREATE_ADMIN', `Administrator created another admin account: ${cleanUsername}`);

    return res.status(201).json({ message: 'Administrator created successfully' });
  } catch (error) {
    console.error('Admin create error:', error);
    return res.status(500).json({ error: 'Internal server error' });
  }
});

// ==========================================================================
// Admin Panel Management Endpoints
// ==========================================================================

// Get global stats
app.get('/api/admin/stats', authenticate, requireAdmin, (req, res) => {
  try {
    const totalUsers = db.prepare('SELECT COUNT(*) as count FROM users').get().count;

    const itemsBreakdown = db.prepare('SELECT type, COUNT(*) as count FROM items GROUP BY type').all();
    const breakdown = { login: 0, card: 0, note: 0, identity: 0 };
    let totalItems = 0;
    itemsBreakdown.forEach(row => {
      if (breakdown[row.type] !== undefined) {
        breakdown[row.type] = row.count;
      }
      totalItems += row.count;
    });

    const decoyCount = db.prepare('SELECT COUNT(*) as count FROM users WHERE duress_hash IS NOT NULL').get().count;

    const filesStats = db.prepare('SELECT COUNT(*) as count, SUM(LENGTH(file_data)) as total_length FROM items WHERE file_data IS NOT NULL').get();
    const filesCount = filesStats.count || 0;
    const filesSizeRaw = filesStats.total_length || 0;
    const filesSizeEst = Math.round(filesSizeRaw * 3 / 4);

    let dbSize = 0;
    try {
      dbSize = fs.statSync('passwords.db').size;
    } catch (e) {
      console.error('Failed to read db size:', e);
    }

    return res.json({
      totalUsers,
      totalItems,
      breakdown,
      activeSessions: sessions.size,
      dbSize,
      decoyCount,
      filesCount,
      filesSizeEst
    });
  } catch (error) {
    console.error('Admin stats error:', error);
    return res.status(500).json({ error: 'Internal server error' });
  }
});

// Get user accounts
app.get('/api/admin/users', authenticate, requireAdmin, (req, res) => {
  try {
    const users = db.prepare(`
      SELECT id, username, created_at, is_admin, is_suspended,
             (duress_hash IS NOT NULL) as decoy_enabled,
             (SELECT COUNT(*) FROM items WHERE user_id = users.id) as item_count
      FROM users
      ORDER BY created_at DESC
    `).all();
    return res.json(users);
  } catch (error) {
    console.error('Admin users error:', error);
    return res.status(500).json({ error: 'Internal server error' });
  }
});

// Toggle admin status
app.put('/api/admin/users/:id/toggle-admin', authenticate, requireAdmin, (req, res) => {
  const { id } = req.params;
  const currentUserId = req.user.userId;

  if (id === currentUserId) {
    return res.status(400).json({ error: 'You cannot toggle your own admin status' });
  }

  try {
    const user = db.prepare('SELECT username, is_admin FROM users WHERE id = ?').get(id);
    if (!user) {
      return res.status(404).json({ error: 'User not found' });
    }

    const newAdminStatus = user.is_admin === 1 ? 0 : 1;
    
    if (newAdminStatus === 0) {
      const adminCount = db.prepare('SELECT COUNT(*) as count FROM users WHERE is_admin = 1').get().count;
      if (adminCount <= 1) {
        return res.status(400).json({ error: 'Cannot demote the only remaining administrator' });
      }
    }

    db.prepare('UPDATE users SET is_admin = ? WHERE id = ?').run(newAdminStatus, id);

    for (const [token, session] of sessions.entries()) {
      if (session.userId === id) {
        session.isAdmin = newAdminStatus === 1;
      }
    }

    logAdminAction('ROLE_TOGGLE', `Toggled admin role for ${user.username} (Now: ${newAdminStatus === 1 ? 'Admin' : 'User'})`);

    return res.json({ message: 'User role updated successfully', isAdmin: newAdminStatus === 1 });
  } catch (error) {
    console.error('Admin toggle-admin error:', error);
    return res.status(500).json({ error: 'Internal server error' });
  }
});

// Delete user account
app.delete('/api/admin/users/:id', authenticate, requireAdmin, (req, res) => {
  const { id } = req.params;
  const currentUserId = req.user.userId;

  if (id === currentUserId) {
    return res.status(400).json({ error: 'You cannot delete your own admin account' });
  }

  try {
    const user = db.prepare('SELECT username, is_admin FROM users WHERE id = ?').get(id);
    if (!user) {
      return res.status(404).json({ error: 'User not found' });
    }

    if (user.is_admin === 1) {
      const adminCount = db.prepare('SELECT COUNT(*) as count FROM users WHERE is_admin = 1').get().count;
      if (adminCount <= 1) {
        return res.status(400).json({ error: 'Cannot delete the only remaining administrator account' });
      }
    }

    db.prepare('DELETE FROM users WHERE id = ?').run(id);

    for (const [token, session] of sessions.entries()) {
      if (session.userId === id) {
        sessions.delete(token);
      }
    }

    logAdminAction('DELETE_USER', `Permanently deleted user account and all vault items for: ${user.username}`);

    return res.json({ message: 'User account deleted successfully' });
  } catch (error) {
    console.error('Admin delete-user error:', error);
    return res.status(500).json({ error: 'Internal server error' });
  }
});

// Toggle suspension status
app.put('/api/admin/users/:id/toggle-suspend', authenticate, requireAdmin, (req, res) => {
  const { id } = req.params;
  const currentUserId = req.user.userId;

  if (id === currentUserId) {
    return res.status(400).json({ error: 'You cannot suspend your own account' });
  }

  try {
    const user = db.prepare('SELECT username, is_admin, is_suspended FROM users WHERE id = ?').get(id);
    if (!user) {
      return res.status(404).json({ error: 'User not found' });
    }

    if (user.is_admin === 1) {
      return res.status(400).json({ error: 'Administrators cannot be suspended' });
    }

    const newSuspendStatus = user.is_suspended === 1 ? 0 : 1;
    db.prepare('UPDATE users SET is_suspended = ? WHERE id = ?').run(newSuspendStatus, id);

    // If suspended, revoke all active sessions for this user
    if (newSuspendStatus === 1) {
      for (const [token, session] of sessions.entries()) {
        if (session.userId === id) {
          sessions.delete(token);
        }
      }
    }

    const actionText = newSuspendStatus === 1 ? 'SUSPEND_USER' : 'UNSUSPEND_USER';
    const detailText = `${newSuspendStatus === 1 ? 'Suspended' : 'Unsuspended'} user account: ${user.username}`;
    logAdminAction(actionText, detailText);

    return res.json({ message: 'User suspension status updated successfully', isSuspended: newSuspendStatus === 1 });
  } catch (error) {
    console.error('Admin toggle-suspend error:', error);
    return res.status(500).json({ error: 'Internal server error' });
  }
});

// Get user vault items metadata
app.get('/api/admin/users/:id/items', authenticate, requireAdmin, (req, res) => {
  const { id } = req.params;
  try {
    const items = db.prepare(`
      SELECT id, type, name, last_modified, created_at, is_decoy,
             (file_data IS NOT NULL) as has_file
      FROM items
      WHERE user_id = ?
      ORDER BY last_modified DESC
    `).all(id);
    return res.json(items);
  } catch (error) {
    console.error('Admin user-items error:', error);
    return res.status(500).json({ error: 'Internal server error' });
  }
});

// Delete user vault item
app.delete('/api/admin/items/:itemId', authenticate, requireAdmin, (req, res) => {
  const { itemId } = req.params;
  try {
    const item = db.prepare('SELECT id FROM items WHERE id = ?').get(itemId);
    if (!item) {
      return res.status(404).json({ error: 'Item not found' });
    }

    db.prepare('DELETE FROM items WHERE id = ?').run(itemId);
    return res.json({ message: 'Vault item deleted successfully' });
  } catch (error) {
    console.error('Admin delete-item error:', error);
    return res.status(500).json({ error: 'Internal server error' });
  }
});

// Get settings
app.get('/api/admin/settings', authenticate, requireAdmin, (req, res) => {
  try {
    const rows = db.prepare('SELECT key, value FROM system_settings').all();
    const settings = {};
    rows.forEach(r => {
      settings[r.key] = r.value;
    });
    return res.json(settings);
  } catch (error) {
    console.error('Admin get-settings error:', error);
    return res.status(500).json({ error: 'Internal server error' });
  }
});

// Update settings
app.post('/api/admin/settings', authenticate, requireAdmin, (req, res) => {
  const { allowRegistration, sessionTimeout, maxUploadSize, appName, appTheme, minPasswordLength, announcementBanner, announcementType } = req.body;

  try {
    const stmt = db.prepare('INSERT OR REPLACE INTO system_settings (key, value) VALUES (?, ?)');
    
    if (allowRegistration !== undefined) {
      stmt.run('allow_registration', String(allowRegistration));
    }
    if (sessionTimeout !== undefined) {
      stmt.run('session_timeout', String(sessionTimeout));
    }
    if (maxUploadSize !== undefined) {
      stmt.run('max_upload_size', String(maxUploadSize));
    }
    if (appName !== undefined) {
      stmt.run('app_name', String(appName).trim());
    }
    if (appTheme !== undefined) {
      stmt.run('app_theme', String(appTheme));
    }
    if (minPasswordLength !== undefined) {
      stmt.run('min_password_length', String(minPasswordLength));
    }
    if (announcementBanner !== undefined) {
      stmt.run('announcement_banner', String(announcementBanner).trim());
    }
    if (announcementType !== undefined) {
      stmt.run('announcement_type', String(announcementType));
    }

    logAdminAction('UPDATE_SETTINGS', 'Updated system configuration settings & policies');

    return res.json({ message: 'Settings saved successfully' });
  } catch (error) {
    console.error('Admin save-settings error:', error);
    return res.status(500).json({ error: 'Internal server error' });
  }
});

// Public System configuration
app.get('/api/system/info', (req, res) => {
  try {
    const rows = db.prepare('SELECT key, value FROM system_settings').all();
    const settings = {};
    rows.forEach(r => {
      settings[r.key] = r.value;
    });

    return res.json({
      appName: settings.app_name || 'Antigravity Vault',
      appTheme: settings.app_theme || 'zinc',
      allowRegistration: settings.allow_registration !== 'false',
      minPasswordLength: parseInt(settings.min_password_length || '8', 10),
      announcementBanner: settings.announcement_banner || '',
      announcementType: settings.announcement_type || 'none'
    });
  } catch (error) {
    return res.status(500).json({ error: 'Server error' });
  }
});

// Purge decoy vault items (Admin Maintenance)
app.post('/api/admin/maintenance/purge-decoys', authenticate, requireAdmin, (req, res) => {
  try {
    const stmt = db.prepare('DELETE FROM items WHERE is_decoy = 1');
    const info = stmt.run();
    
    logAdminAction('PURGE_DECOYS', `Purged ${info.changes} decoy vault items from the database`);
    
    return res.json({ message: 'Decoy vault items purged successfully', changes: info.changes });
  } catch (error) {
    console.error('Purge decoy items error:', error);
    return res.status(500).json({ error: 'Internal server error' });
  }
});

// Download database backup (Admin Maintenance)
app.get('/api/admin/maintenance/backup', authenticate, requireAdmin, (req, res) => {
  try {
    const backupPath = path.join(__dirname, 'passwords.db');
    if (!fs.existsSync(backupPath)) {
      return res.status(404).json({ error: 'Database file not found' });
    }
    
    logAdminAction('DOWNLOAD_BACKUP', 'Downloaded system database backup (passwords.db)');
    
    return res.download(backupPath, 'passwords_backup.db');
  } catch (error) {
    console.error('Backup download error:', error);
    return res.status(500).json({ error: 'Internal server error' });
  }
});

// Seed mock decoy data (Admin Maintenance)
app.post('/api/admin/maintenance/seed-decoys', authenticate, requireAdmin, (req, res) => {
  try {
    const mockUsers = [
      { username: 'john_doe_decoy', passwordsCount: 4 },
      { username: 'crypto_vault_test', passwordsCount: 5 },
      { username: 'secure_decoy_user', passwordsCount: 3 }
    ];

    let usersCreated = 0;
    let itemsCreated = 0;

    mockUsers.forEach(mu => {
      const existing = db.prepare('SELECT id FROM users WHERE username = ?').get(mu.username);
      let userId;
      if (existing) {
        userId = existing.id;
      } else {
        userId = crypto.randomUUID();
        const fakeSalt = crypto.randomBytes(16).toString('hex');
        const fakeAuthKey = crypto.randomBytes(32).toString('hex');
        const authHash = hashAuthKey(fakeAuthKey, fakeSalt);
        db.prepare('INSERT INTO users (id, username, salt, auth_hash, is_admin) VALUES (?, ?, ?, ?, 0)').run(userId, mu.username, fakeSalt, authHash);
        usersCreated++;
      }

      const mockTypes = ['login', 'card', 'note', 'identity'];
      const mockNames = ['Google Decoy Account', 'Amazon Decoy Login', 'Netflix Decoy Profile', 'Decoy Credit Card', 'Decoy Secure Note', 'Mock Passport Scan'];

      for (let i = 0; i < mu.passwordsCount; i++) {
        const type = mockTypes[i % mockTypes.length];
        const name = mockNames[(i + mu.passwordsCount) % mockNames.length] + ` (${i+1})`;
        const itemId = crypto.randomUUID();

        db.prepare(`
          INSERT INTO items (id, user_id, type, name, username, password, url, notes, favorite, is_decoy)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1)
        `).run(
          itemId,
          userId,
          type,
          `EncryptedMockName_${crypto.randomBytes(4).toString('hex')}`,
          `decoy_user_${i}`,
          `encrypted_pass_${crypto.randomBytes(8).toString('hex')}`,
          `https://decoy-site-${i}.com`,
          `This is a decoy secure entry for testing purposes.`,
          i % 3 === 0 ? 1 : 0
        );
        itemsCreated++;
      }
    });

    logAdminAction('SEED_DECOYS', `Generated ${usersCreated} mock decoy users and ${itemsCreated} decoy vault items.`);
    return res.json({ message: 'Decoy mock data seeded successfully', usersCreated, itemsCreated });
  } catch (error) {
    console.error('Seed decoys error:', error);
    return res.status(500).json({ error: 'Internal server error' });
  }
});

// Get Admin activity logs (Admin Panel)
app.get('/api/admin/logs', authenticate, requireAdmin, (req, res) => {
  try {
    const logs = db.prepare('SELECT id, action, details, timestamp FROM system_logs ORDER BY timestamp DESC LIMIT 100').all();
    return res.json(logs);
  } catch (error) {
    console.error('Get logs error:', error);
    return res.status(500).json({ error: 'Internal server error' });
  }
});

// Clear Admin activity logs (Admin Panel)
app.delete('/api/admin/logs', authenticate, requireAdmin, (req, res) => {
  try {
    db.prepare('DELETE FROM system_logs').run();
    logAdminAction('CLEAR_LOGS', 'Cleared administrator activity logs');
    return res.json({ message: 'Activity logs cleared successfully' });
  } catch (error) {
    console.error('Clear logs error:', error);
    return res.status(500).json({ error: 'Internal server error' });
  }
});

// List all active sessions (Admin Maintenance)
app.get('/api/admin/sessions', authenticate, requireAdmin, (req, res) => {
  try {
    const activeSessions = [];
    for (const [token, session] of sessions.entries()) {
      activeSessions.push({
        tokenSummary: token.substring(0, 8) + '...',
        token: token,
        username: session.username,
        expiresAt: new Date(session.expiresAt).toISOString(),
        isAdmin: session.isAdmin
      });
    }
    return res.json(activeSessions);
  } catch (error) {
    console.error('Sessions list error:', error);
    return res.status(500).json({ error: 'Internal server error' });
  }
});

// Kill/revoke a specific session
app.delete('/api/admin/sessions/:token', authenticate, requireAdmin, (req, res) => {
  const { token } = req.params;
  try {
    const session = sessions.get(token);
    if (session) {
      sessions.delete(token);
      logAdminAction('REVOKE_SESSION', `Revoked active session for user: ${session.username}`);
      return res.json({ message: 'Session revoked successfully' });
    } else {
      return res.status(404).json({ error: 'Session not found' });
    }
  } catch (error) {
    console.error('Session revoke error:', error);
    return res.status(500).json({ error: 'Internal server error' });
  }
});

// Error handling middleware
app.use((err, req, res, next) => {
  console.error(err.stack);
  res.status(500).json({ error: 'Something went wrong!' });
});

// Start the server
app.listen(PORT, () => {
  console.log(`Server is running at http://localhost:${PORT}`);
  console.log(`Open your browser to start using Antigravity Password Manager.`);
});
