import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { parseTheme } from '../src/theme.js';
import { parseApprovalEvent, parseSubmission, submissionDigest, approvalCommand, approvedEntry } from '../src/submissions.js';
import { preparePreset } from '../src/presets.js';
import { pendingIssues } from '../src/pending.js';

const theme = parseTheme(await readFile(new URL('../examples/default.pbcolors', import.meta.url), 'utf8'));
function fixture() {
  return { number: 42, title: '[Theme] Paper garden', state: 'open', user: { login: 'Contributor' },
    body: `### Theme name\n\nPaper garden\n\n### Creator credit\n\nExample author\n\n### Description and credits\n\nOriginal palette.\n\n### Theme JSON\n\n\`\`\`json\n${JSON.stringify(theme)}\n\`\`\`\n\n### Paperback version checked\n\nPreview only\n\n### Permission and credit\n\n- [x] I have permission to submit this theme and have credited any original creators.\n- [x] I agree to share my contribution under this project's MIT license, with required upstream notices preserved.` };
}

/* ==============================
   REVIEW AND APPROVAL DATA
   ============================== */

test('valid issue form becomes a current-format credited community preset', () => {
  const issue = fixture();
  const submission = parseSubmission(issue);
  const entry = approvedEntry(issue, submission);
  assert.equal(entry.name, 'Paper garden');
  assert.equal(entry.creator, 'Example author');
  assert.equal(entry.issue, 42);
  assert.deepEqual(preparePreset(entry).theme, entry.theme);
  assert.equal(entry.theme.presetCredit.creator, 'Example author');
  assert.deepEqual(submission.theme, theme);
});

test('closed issues, pull requests, invalid JSON and missing permission are rejected', () => {
  const closed = fixture(); closed.state = 'closed';
  assert.throws(() => parseSubmission(closed), /open theme submission/);
  const pr = fixture(); pr.pull_request = {};
  assert.throws(() => parseSubmission(pr), /open theme submission/);
  const permission = fixture(); permission.body = permission.body.replace('- [x]', '- [ ]');
  assert.throws(() => parseSubmission(permission), /permission/);
  const bad = fixture(); bad.body = bad.body.replace(JSON.stringify(theme), '{"accent":null}');
  assert.throws(() => parseSubmission(bad), /Missing/);
  const repeated = fixture(); repeated.body += '\n### Creator credit\n\nAnother author';
  assert.throws(() => parseSubmission(repeated), /duplicate/);
});

test('approval fingerprints change when reviewed theme, title, author or issue changes', async () => {
  const issue = fixture();
  const digest = await submissionDigest(issue);
  assert.equal(approvalCommand(digest), `/approve-theme ${digest}`);
  for (const edit of [item => { item.body += '\nEdited'; }, item => { item.title += ' changed'; },
    item => { item.user.login = 'SomeoneElse'; }, item => { item.number++; }]) {
    const changed = structuredClone(issue); edit(changed);
    assert.notEqual(await submissionDigest(changed), digest);
  }
  assert.throws(() => approvalCommand('not-a-fingerprint'));
});

test('submission strings stay data and do not alter theme objects', () => {
  const issue = fixture();
  issue.body = issue.body.replace('Paper garden\n', '<script>alert(1)</script>\n');
  const parsed = parseSubmission(issue);
  assert.equal(parsed.name, '<script>alert(1)</script>');
  assert.deepEqual(parsed.theme, theme);
});

test('pending list paginates, excludes pull requests, and reports API failure', async () => {
  let calls = 0;
  const request = async () => ({ ok: true, json: async () => ++calls === 1
    ? Array.from({ length: 100 }, (_, i) => ({ ...fixture(), number: i + 1 }))
    : [{ ...fixture(), pull_request: {} }] });
  assert.equal((await pendingIssues(request)).length, 100);
  assert.equal(calls, 2);
  await assert.rejects(() => pendingIssues(async () => ({ ok: false, status: 403 })), /limit/);
});

test('approval workflow rejects non-owner events, other repositories and pull requests', () => {
  const event = { repository: { full_name: 'ChimeraGaming/Paperback-Theme-Editor-UI' },
    comment: { user: { login: 'ChimeraGaming' }, body: '/approve-theme ' + 'a'.repeat(64) },
    sender: { login: 'ChimeraGaming' }, issue: { number: 42 } };
  assert.equal(parseApprovalEvent(event, event.repository.full_name), 'a'.repeat(64));
  for (const alter of [item => { item.comment.user.login = 'Contributor'; },
    item => { item.sender.login = 'Contributor'; }, item => { item.repository.full_name = 'someone/fork'; },
    item => { item.issue.pull_request = {}; }, item => { item.comment.body += ' extra'; }]) {
    const invalid = structuredClone(event); alter(invalid);
    assert.throws(() => parseApprovalEvent(invalid, event.repository.full_name));
  }
});

test('queue refresh bypasses cached empty responses', async () => {
  let requestUrl;
  let requestOptions;
  const result = await pendingIssues(async (url, options) => {
    requestUrl = new URL(url); requestOptions = options;
    return { ok: true, json: async () => [fixture()] };
  });
  assert.equal(result.length, 1);
  assert.ok(requestUrl.searchParams.has('_refresh'));
  assert.equal(requestOptions.cache, 'no-store');
});
