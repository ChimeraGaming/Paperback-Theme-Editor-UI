import test from 'node:test';
import assert from 'node:assert/strict';
import { savedAdminKey, hasSavedAdmin, saveAdminToken, unlockAdminToken,
  forgetSavedAdmin } from '../src/saved-login.js';

const password = 'A private test password 123!';
const dummyToken = 'github_pat_dummy_test_token_only_0123456789';

function memoryStorage() {
  const values = new Map();
  return {
    getItem(key) { return values.get(key) ?? null; },
    setItem(key, value) { values.set(key, String(value)); },
    removeItem(key) { values.delete(key); }
  };
}

/* ==============================
   SAVED DEVICE LOGIN
   ============================== */

test('saved token unlocks from stored data with a case-insensitive Admin username', async () => {
  const storage = memoryStorage();
  assert.equal(savedAdminKey, 'paperback-theme-editor-ui.admin.v1');
  assert.equal(hasSavedAdmin(storage), false);
  await saveAdminToken(password, dummyToken, storage);
  assert.equal(hasSavedAdmin(storage), true);
  assert.equal(await unlockAdminToken('Admin', password, storage), dummyToken);
  // A fresh storage interface simulates reopening the page without in-memory credentials.
  const reopened = { getItem: storage.getItem.bind(storage) };
  assert.equal(await unlockAdminToken('aDmIn', password, reopened), dummyToken);
});

test('stored login contains randomized encryption data and no plaintext credentials', async () => {
  const storage = memoryStorage();
  await saveAdminToken(password, dummyToken, storage);
  const serialized = storage.getItem(savedAdminKey);
  const first = JSON.parse(serialized);
  assert.equal(first.version, 1);
  assert.equal(first.username, 'Admin');
  assert.equal(first.repository, 'ChimeraGaming/Paperback-Theme-Editor-UI');
  assert.equal(Buffer.from(first.salt, 'base64').length, 32);
  assert.equal(Buffer.from(first.iv, 'base64').length, 12);
  assert.ok(Buffer.from(first.ciphertext, 'base64').length > dummyToken.length);
  assert.equal(serialized.includes(password), false);
  assert.equal(serialized.includes(dummyToken), false);
  await saveAdminToken(password, dummyToken, storage);
  const second = JSON.parse(storage.getItem(savedAdminKey));
  assert.notEqual(second.salt, first.salt);
  assert.notEqual(second.iv, first.iv);
  assert.notEqual(second.ciphertext, first.ciphertext);
});

test('wrong password or another username cannot unlock the token', async () => {
  const storage = memoryStorage();
  await saveAdminToken(password, dummyToken, storage);
  await assert.rejects(() => unlockAdminToken('Admin', 'A different private password!', storage));
  await assert.rejects(() => unlockAdminToken('SomeoneElse', password, storage));
  assert.equal(await unlockAdminToken('Admin', password, storage), dummyToken);
});

test('corrupted ciphertext and changed identity or encryption metadata are rejected', async () => {
  const storage = memoryStorage();
  await saveAdminToken(password, dummyToken, storage);
  const original = JSON.parse(storage.getItem(savedAdminKey));
  for (const change of [
    record => { record.version = 2; },
    record => { record.username = 'SomeoneElse'; },
    record => { record.repository = 'someone/another-repository'; },
    record => { record.salt = 'AA=='; },
    record => { record.iv = 'AA=='; },
    record => { record.ciphertext = 'not base64!'; },
    record => {
      const bytes = Buffer.from(record.ciphertext, 'base64');
      bytes[0] ^= 1;
      record.ciphertext = bytes.toString('base64');
    }
  ]) {
    const record = structuredClone(original);
    change(record);
    storage.setItem(savedAdminKey, JSON.stringify(record));
    await assert.rejects(() => unlockAdminToken('Admin', password, storage));
  }
  storage.setItem(savedAdminKey, '{broken JSON');
  await assert.rejects(() => unlockAdminToken('Admin', password, storage));
});

test('weak or oversized passwords cannot create a saved login', async () => {
  const storage = memoryStorage();
  for (const value of ['', 'short', ' '.repeat(12), 'x'.repeat(257)]) {
    await assert.rejects(() => saveAdminToken(value, dummyToken, storage));
    assert.equal(storage.getItem(savedAdminKey), null);
  }
});

test('forgetting a device removes only the saved credential record', async () => {
  const storage = memoryStorage();
  storage.setItem('paperback-theme-editor-ui.draft.v1', 'keep my theme');
  await saveAdminToken(password, dummyToken, storage);
  await forgetSavedAdmin(storage);
  assert.equal(hasSavedAdmin(storage), false);
  assert.equal(storage.getItem(savedAdminKey), null);
  assert.equal(storage.getItem('paperback-theme-editor-ui.draft.v1'), 'keep my theme');
  await assert.rejects(() => unlockAdminToken('Admin', password, storage));
});

test('blocked or full storage reports failure without writing plaintext', async () => {
  const writes = [];
  const full = {
    getItem() { return null; },
    setItem(key, value) { writes.push(String(value)); throw new Error('Storage full'); }
  };
  await assert.rejects(() => saveAdminToken(password, dummyToken, full));
  assert.equal(writes.length, 1);
  assert.equal(writes[0].includes(dummyToken), false);
  assert.equal(writes[0].includes(password), false);
  const blocked = { getItem() { throw new Error('Storage blocked'); } };
  await assert.rejects(() => unlockAdminToken('Admin', password, blocked));
});
