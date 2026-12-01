import { repository } from './submissions.js';

/* ==============================
   ENCRYPTED DEVICE LOGIN
   ============================== */

export const savedAdminKey = 'paperback-theme-editor-ui.admin.v1';
const encoder = new TextEncoder();
const iterations = 600000;
const context = encoder.encode(JSON.stringify([1, repository, 'Admin']));

function base64(bytes) {
  return btoa(String.fromCharCode(...new Uint8Array(bytes)));
}

function bytes(value, length) {
  if (typeof value !== 'string' || value.length > 12000 || !/^[A-Za-z0-9+/]+={0,2}$/.test(value)) {
    throw new Error('Saved login is damaged. Forget this device and set it up again.');
  }
  const result = Uint8Array.from(atob(value), character => character.charCodeAt(0));
  if ((length && result.length !== length) || base64(result) !== value) {
    throw new Error('Saved login is damaged. Forget this device and set it up again.');
  }
  return result;
}

async function passwordKey(password, salt) {
  if (!globalThis.crypto?.subtle) throw new Error('Saved login requires HTTPS or the local development server.');
  const material = await crypto.subtle.importKey('raw', encoder.encode(password), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey({ name: 'PBKDF2', salt, iterations, hash: 'SHA-256' },
    material, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
}

export function hasSavedAdmin(storage = globalThis.localStorage) {
  return storage.getItem(savedAdminKey) !== null;
}

export async function saveAdminToken(password, token, storage = globalThis.localStorage, isCurrent = () => true) {
  if (typeof password !== 'string' || password.trim().length < 12 || password.length > 256) {
    throw new Error('Choose a private password with 12 to 256 characters.');
  }
  if (typeof token !== 'string' || !token.trim() || token.length > 4096) throw new Error('Enter a valid GitHub token.');
  const salt = crypto.getRandomValues(new Uint8Array(32));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const key = await passwordKey(password, salt);
  const ciphertext = await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: context }, key, encoder.encode(token.trim()));
  const record = { version: 1, username: 'Admin', repository,
    salt: base64(salt), iv: base64(iv), ciphertext: base64(ciphertext) };
  // A logout or reset during encryption must not recreate a saved credential.
  if (!isCurrent()) throw new Error('Sign-in was cancelled.');
  try { storage.setItem(savedAdminKey, JSON.stringify(record)); }
  catch { throw new Error('This browser could not save your encrypted login. Check its storage settings and try again.'); }
}

export async function unlockAdminToken(username, password, storage = globalThis.localStorage) {
  if (typeof username !== 'string' || username.trim().toLowerCase() !== 'admin'
    || typeof password !== 'string' || !password || password.length > 256) {
    throw new Error('Username or password is incorrect.');
  }
  const raw = storage.getItem(savedAdminKey);
  if (!raw) throw new Error('Set up Admin on this browser first.');
  let record;
  try { record = JSON.parse(raw); }
  catch { throw new Error('Saved login is damaged. Forget this device and set it up again.'); }
  if (record?.version !== 1 || record.username !== 'Admin' || record.repository !== repository) {
    throw new Error('Saved login is damaged. Forget this device and set it up again.');
  }
  const salt = bytes(record.salt, 32);
  const iv = bytes(record.iv, 12);
  const ciphertext = bytes(record.ciphertext);
  if (ciphertext.length < 17 || ciphertext.length > 4112) throw new Error('Saved login is damaged.');
  const key = await passwordKey(password, salt);
  try {
    const decrypted = await crypto.subtle.decrypt({ name: 'AES-GCM', iv, additionalData: context }, key, ciphertext);
    const token = new TextDecoder('utf-8', { fatal: true }).decode(decrypted);
    if (!token.trim()) throw new Error();
    return token;
  } catch { throw new Error('Password is incorrect or the saved login is damaged.'); }
}

export function forgetSavedAdmin(storage = globalThis.localStorage) {
  storage.removeItem(savedAdminKey);
}
