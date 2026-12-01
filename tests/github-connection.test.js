import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizeGitHubToken, requestGitHub, checkGitHubConnection } from '../src/github-connection.js';
import { AdminAccess } from '../src/admin-auth.js';

test('token paste accepts outer whitespace and Bearer prefix but rejects broken headers', () => {
  assert.equal(normalizeGitHubToken('  fixture_token_only  '), 'fixture_token_only');
  assert.equal(normalizeGitHubToken('Authorization: Bearer fixture_token_only'), 'fixture_token_only');
  for (const token of ['', 'fixture token', 'fixture\n_token', 'fixture\r_token', '“fixture_token”', 'fixture_\u200btoken']) {
    assert.throws(() => normalizeGitHubToken(token));
  }
});

test('malformed pasted token is rejected before any network request or save', async () => {
  let requests = 0;
  const access = new AdminAccess({ request: async () => { requests++; } });
  await assert.rejects(() => access.remember('Private test password', 'fixture\n_token'), /line breaks/);
  assert.equal(requests, 0);
  assert.equal(access.token, '');
});

test('connection helper omits cookies and rejects credential redirects or other hosts', async () => {
  let options;
  await requestGitHub('https://api.github.com/user', {}, async (url, settings) => { options = settings; return { ok: true }; });
  assert.equal(options.credentials, 'omit');
  assert.equal(options.redirect, 'error');
  assert.equal(options.referrerPolicy, 'no-referrer');
  assert.ok(options.signal instanceof AbortSignal);
  await assert.rejects(() => requestGitHub('https://example.com/user'), /only/);
});

test('reachability check never sends a credential and distinguishes HTTP from transport failure', async () => {
  assert.match(await checkGitHubConnection(async (url, options) => {
    assert.equal(new URL(url).origin, 'https://api.github.com');
    assert.equal(options.headers.Authorization, undefined);
    return { ok: true, status: 200 };
  }), /reachable/);
  assert.match(await checkGitHubConnection(async () => ({ ok: false, status: 403 })), /HTTP 403/);
  await assert.rejects(() => checkGitHubConnection(async () => { throw Error('offline'); }), error => error.code === 'network');
});
