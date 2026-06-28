/**
 * Cryptography Helpers for Antigravity Password Manager
 * Handles PBKDF2/HKDF key derivation and AES-GCM client-side encryption/decryption.
 */

// Global state for keys (held in memory only, never stored in localStorage/sessionStorage)
let sessionCryptoKey = null; // AES-GCM CryptoKey for encrypt/decrypt
let sessionAuthKey = null;   // Hex string for API authentication
let sessionUsername = null;  // Current username

const encoder = new TextEncoder();
const decoder = new TextDecoder();

/**
 * Derives both the Encryption Key (CryptoKey) and the Authentication Key (Hex)
 * from the master password and salt using PBKDF2 and HKDF.
 * 
 * @param {string} password - The master password
 * @param {string} username - The username
 * @param {string} salt - The unique salt from server
 * @returns {Promise<{encKey: CryptoKey, authKey: string}>}
 */
export async function deriveKeys(password, username, salt) {
  // 1. Base key from password
  const passwordBytes = encoder.encode(password);
  const baseKey = await window.crypto.subtle.importKey(
    'raw',
    passwordBytes,
    { name: 'PBKDF2' },
    false,
    ['deriveBits', 'deriveKey']
  );

  // 2. Derive 256-bit Master Key using PBKDF2
  const saltBytes = encoder.encode(username.toLowerCase() + salt);
  const masterKeyBits = await window.crypto.subtle.deriveBits(
    {
      name: 'PBKDF2',
      salt: saltBytes,
      iterations: 100000,
      hash: 'SHA-256'
    },
    baseKey,
    256
  );

  // 3. Import Master Key bits into an HKDF-capable key
  const masterKey = await window.crypto.subtle.importKey(
    'raw',
    masterKeyBits,
    { name: 'HKDF' },
    false,
    ['deriveKey', 'deriveBits']
  );

  // 4. Derive AES-GCM Encryption Key via HKDF
  const encKey = await window.crypto.subtle.deriveKey(
    {
      name: 'HKDF',
      hash: 'SHA-256',
      salt: new Uint8Array(0),
      info: encoder.encode('antigravity-encryption-key')
    },
    masterKey,
    { name: 'AES-GCM', length: 256 },
    true, // Set extractable: true to allow key persistence in localStorage
    ['encrypt', 'decrypt']
  );

  // 5. Derive Server Authentication Key via HKDF
  const authBits = await window.crypto.subtle.deriveBits(
    {
      name: 'HKDF',
      hash: 'SHA-256',
      salt: new Uint8Array(0),
      info: encoder.encode('antigravity-auth-key')
    },
    masterKey,
    256
  );

  // Convert Auth Key bits to hex
  const authKey = Array.from(new Uint8Array(authBits))
    .map(b => b.toString(16).padStart(2, '0'))
    .join('');

  return { encKey, authKey };
}

/**
 * Encrypts plaintext string using AES-GCM.
 * Returns format: "IV_Base64:Ciphertext_Base64"
 */
export async function encryptText(plaintext, cryptoKey) {
  if (!plaintext) return '';
  
  const iv = window.crypto.getRandomValues(new Uint8Array(12));
  const plaintextBytes = encoder.encode(plaintext);
  
  const ciphertextBytes = await window.crypto.subtle.encrypt(
    { name: 'AES-GCM', iv: iv },
    cryptoKey,
    plaintextBytes
  );

  const ivBase64 = btoa(String.fromCharCode(...iv));
  const ciphertextBase64 = btoa(String.fromCharCode(...new Uint8Array(ciphertextBytes)));

  return `${ivBase64}:${ciphertextBase64}`;
}

/**
 * Decrypts encrypted string format "IV_Base64:Ciphertext_Base64" using AES-GCM.
 * Returns plaintext string.
 */
export async function decryptText(encryptedString, cryptoKey) {
  if (!encryptedString) return '';
  
  const parts = encryptedString.split(':');
  if (parts.length !== 2) {
    throw new Error('Invalid encrypted format');
  }

  const iv = Uint8Array.from(atob(parts[0]), c => c.charCodeAt(0));
  const ciphertext = Uint8Array.from(atob(parts[1]), c => c.charCodeAt(0));

  const decryptedBytes = await window.crypto.subtle.decrypt(
    { name: 'AES-GCM', iv: iv },
    cryptoKey,
    ciphertext
  );

  return decoder.decode(decryptedBytes);
}

/**
 * Helper to set global session keys in memory
 */
export function setSessionKeys(username, encKey, authKey) {
  sessionUsername = username;
  sessionCryptoKey = encKey;
  sessionAuthKey = authKey;
}

/**
 * Helper to get global session keys
 */
export function getSessionKeys() {
  return {
    username: sessionUsername,
    cryptoKey: sessionCryptoKey,
    authKey: sessionAuthKey
  };
}

/**
 * Clears global session keys from memory (logout/lock)
 */
export function clearSessionKeys() {
  sessionUsername = null;
  sessionCryptoKey = null;
  sessionAuthKey = null;
}

/**
 * Generates a strong random password
 */
export function generatePassword({ length = 16, upper = true, lower = true, numbers = true, symbols = true }) {
  const upperChars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
  const lowerChars = 'abcdefghijklmnopqrstuvwxyz';
  const numberChars = '0123456789';
  const symbolChars = '!@#$%^&*()_+-=[]{}|;:,.<>?';

  let charPool = '';
  let mandatoryChars = [];

  if (upper) {
    charPool += upperChars;
    mandatoryChars.push(upperChars[Math.floor(Math.random() * upperChars.length)]);
  }
  if (lower) {
    charPool += lowerChars;
    mandatoryChars.push(lowerChars[Math.floor(Math.random() * lowerChars.length)]);
  }
  if (numbers) {
    charPool += numberChars;
    mandatoryChars.push(numberChars[Math.floor(Math.random() * numberChars.length)]);
  }
  if (symbols) {
    charPool += symbolChars;
    mandatoryChars.push(symbolChars[Math.floor(Math.random() * symbolChars.length)]);
  }

  if (charPool === '') return '';

  const passwordArray = [];
  // Fill the rest of the password
  const randomValues = new Uint32Array(length - mandatoryChars.length);
  window.crypto.getRandomValues(randomValues);

  for (let i = 0; i < randomValues.length; i++) {
    passwordArray.push(charPool[randomValues[i] % charPool.length]);
  }

  // Inject mandatory characters at random spots to ensure they are present
  for (const char of mandatoryChars) {
    const insertIdx = Math.floor(Math.random() * (passwordArray.length + 1));
    passwordArray.splice(insertIdx, 0, char);
  }

  return passwordArray.join('');
}

// Convert Base32 secret string to byte array
function base32ToBytes(base32) {
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
  const cleaned = base32.replace(/=+$/, '').replace(/\s/g, '').toUpperCase();
  const len = cleaned.length;
  const bytes = new Uint8Array(Math.floor((len * 5) / 8));
  
  let keep = 0;
  let bitLen = 0;
  let byteIdx = 0;
  
  for (let i = 0; i < len; i++) {
    const val = alphabet.indexOf(cleaned[i]);
    if (val === -1) continue; // Skip invalid chars
    
    keep = (keep << 5) | val;
    bitLen += 5;
    
    if (bitLen >= 8) {
      bytes[byteIdx++] = (keep >> (bitLen - 8)) & 0xff;
      bitLen -= 8;
    }
  }
  return bytes;
}

// Generate a 6-digit TOTP code locally in-browser
export async function generateTOTP(secret, timeStep = 30) {
  try {
    const keyBytes = base32ToBytes(secret);
    if (keyBytes.length === 0) return 'Error';
    
    const epoch = Math.floor(Date.now() / 1000);
    const counterVal = Math.floor(epoch / timeStep);
    
    const counterBytes = new Uint8Array(8);
    let temp = counterVal;
    for (let i = 7; i >= 0; i--) {
      counterBytes[i] = temp & 0xff;
      temp = Math.floor(temp / 256);
    }
    
    const hmacKey = await window.crypto.subtle.importKey(
      'raw',
      keyBytes,
      { name: 'HMAC', hash: { name: 'SHA-1' } },
      false,
      ['sign']
    );
    
    const signature = await window.crypto.subtle.sign(
      'HMAC',
      hmacKey,
      counterBytes
    );
    
    const sigBytes = new Uint8Array(signature);
    const offset = sigBytes[sigBytes.length - 1] & 0x0f;
    const binary = 
      ((sigBytes[offset] & 0x7f) << 24) |
      ((sigBytes[offset + 1] & 0xff) << 16) |
      ((sigBytes[offset + 2] & 0xff) << 8) |
      (sigBytes[offset + 3] & 0xff);
    
    const otp = binary % 1000000;
    return otp.toString().padStart(6, '0');
  } catch (e) {
    console.error('TOTP Generation error:', e);
    return 'Error';
  }
}

/**
 * Exports a CryptoKey to raw base64 string.
 */
export async function exportKeyToBase64(cryptoKey) {
  const exported = await window.crypto.subtle.exportKey('raw', cryptoKey);
  return btoa(String.fromCharCode(...new Uint8Array(exported)));
}

/**
 * Imports a CryptoKey from raw base64 string.
 */
export async function importKeyFromBase64(base64Str) {
  const binary = atob(base64Str);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return window.crypto.subtle.importKey(
    'raw',
    bytes,
    { name: 'AES-GCM' },
    true,
    ['encrypt', 'decrypt']
  );
}
