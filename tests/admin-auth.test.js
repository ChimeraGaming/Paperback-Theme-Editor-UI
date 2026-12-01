import test from 'node:test';
import assert from 'node:assert/strict';
import { AdminAccess } from '../src/admin-auth.js';
import { savedAdminKey, saveAdminToken } from '../src/saved-login.js';

const password = 'Private test passphrase 2026';
const dummyToken = 'dummy-credential-for-local-tests-only';
const owner = { login: 'ChimeraGaming' };
function storage() {
  const values = new Map();
  return { getItem: key => values.get(key) ?? null, setItem: (key, value) => values.set(key, value),
    removeItem: key => values.delete(key) };
}
const verified = async () => ({ ok: true, status: 200, json: async () => owner });

/* ==============================
   PASSWORD-ONLY ADMIN ACCESS
   ============================== */

test('one-time setup allows a fresh session to log in with only Admin and password', async () => {
  const saved = storage();
  const first = new AdminAccess({ request: verified, storage: saved });
  await first.remember(password, dummyToken);
  assert.equal(first.token, dummyToken);
  first.cancel();
  assert.equal(first.token, '');
  let checks = 0;
  const reopened = new AdminAccess({ storage: saved, request: async (url, options) => {
    checks++;
    assert.equal(url, 'https://api.github.com/user');
    assert.equal(options.headers.Authorization, `Bearer ${dummyToken}`);
    return verified();
  } });
  assert.deepEqual(await reopened.login('Admin', password), owner);
  assert.equal(reopened.token, dummyToken);
  assert.equal(checks, 1);
});

test('expired and non-owner credentials never open an Admin session', async () => {
  for (const response of [{ ok: false, status: 401 },
    { ok: true, status: 200, json: async () => ({ login: 'SomeoneElse' }) }]) {
    const saved = storage();
    await saveAdminToken(password, dummyToken, saved);
    const access = new AdminAccess({ storage: saved, request: async () => response });
    await assert.rejects(() => access.login('Admin', password));
    assert.equal(access.token, '');
  }
});

test('setup verifies ownership before saving anything', async () => {
  const saved = storage();
  const access = new AdminAccess({ storage: saved,
    request: async () => ({ ok: true, status: 200, json: async () => ({ login: 'Other' }) }) });
  await assert.rejects(() => access.remember(password, dummyToken));
  assert.equal(saved.getItem(savedAdminKey), null);
  assert.equal(access.token, '');
});

test('logout during GitHub verification cannot restore a token or save a login', async () => {
  const saved = storage();
  let finish;
  const access = new AdminAccess({ storage: saved, request: () => new Promise(resolve => { finish = resolve; }) });
  const pending = access.remember(password, dummyToken);
  access.cancel();
  finish(await verified());
  await assert.rejects(() => pending, /cancelled/);
  assert.equal(access.token, '');
  assert.equal(saved.getItem(savedAdminKey), null);
});

test('forget during decryption cancels login and leaves the device empty', async () => {
  const saved = storage();
  await saveAdminToken(password, dummyToken, saved);
  let requests = 0;
  const access = new AdminAccess({ storage: saved, request: async () => { requests++; return verified(); } });
  const pending = access.login('Admin', password);
  access.forget();
  await assert.rejects(() => pending, /cancelled/);
  assert.equal(access.token, '');
  assert.equal(saved.getItem(savedAdminKey), null);
  assert.equal(requests, 0);
});

test('cancelled encryption cannot write a stored token', async () => {
  const saved = storage();
  await assert.rejects(() => saveAdminToken(password, dummyToken, saved, () => false), /cancelled/);
  assert.equal(saved.getItem(savedAdminKey), null);
});

test('network and storage failures do not open an authenticated session', async () => {
  const saved = storage();
  const offline = new AdminAccess({ storage: saved, request: async () => { throw new Error('offline'); } });
  await assert.rejects(() => offline.remember(password, dummyToken), /reach/);
  assert.equal(offline.token, '');
  const full = new AdminAccess({ request: verified, storage: { ...saved, setItem() { throw new Error('quota'); } } });
  await assert.rejects(() => full.remember(password, dummyToken), /save/);
  assert.equal(full.token, '');
});

test('cancellation between verification and login completion cannot restore access', async () => {
  const saved = storage();
  await saveAdminToken(password, dummyToken, saved);
  let access;
  access = new AdminAccess({ storage: saved, request: async () => ({ ok: true, status: 200,
    json: async () => {
      queueMicrotask(() => queueMicrotask(() => access.cancel()));
      return owner;
    } }) });
  await assert.rejects(() => access.login('Admin', password), /cancelled/);
  assert.equal(access.token, '');
});

test('GitHub verification calls the request without using AdminAccess as its receiver', async () => {
  const saved = storage();
  const access = new AdminAccess({ storage: saved, request: async function (url) {
    assert.equal(this, undefined, 'Native browser fetch rejects an AdminAccess receiver');
    assert.equal(url, 'https://api.github.com/user');
    return verified();
  } });
  await access.remember(password, dummyToken);
  assert.equal(access.token, dummyToken);
});
