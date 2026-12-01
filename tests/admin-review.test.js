import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { waitForApproval } from '../src/admin-review.js';
import { repository, submissionDigest, parseSubmission, approvedEntry } from '../src/submissions.js';
import { submissionDraft } from '../src/submission-draft.js';
import { parseTheme } from '../src/theme.js';

const publicTheme = await readFile(new URL('../examples/default.pbcolors', import.meta.url), 'utf8');
const issuePath = `/repos/${repository}/issues/42`;
const catalogPath = `/repos/${repository}/contents/presets/community.json`;
function fixture({ name = 'Paper garden', creator = 'Example author' } = {}) {
  const draft = submissionDraft(parseTheme(publicTheme), { title: name, name, creator, version: 'Preview only' });
  return { number: 42, title: draft.title, state: 'open', user: { login: 'Contributor' }, body: draft.body };
}
function entryFor(issue) { return approvedEntry(issue, parseSubmission(issue)); }
function catalog(themes) {
  return { encoding: 'base64', content: Buffer.from(JSON.stringify({ themes }), 'utf8').toString('base64') };
}
const noPause = async () => {};
const expectedDigest = await submissionDigest(fixture());

/* ==============================
   APPROVAL PROGRESS
   ============================== */

test('approval waits for workflow closure and confirms the collection entry', async () => {
  const issue = fixture();
  const digest = await submissionDigest(issue);
  const calls = [];
  const pauses = [];
  let reads = 0;
  const outcome = await waitForApproval(42, digest, async (path, options) => {
    calls.push(path);
    assert.equal(options, undefined);
    if (path === catalogPath) {
      assert.equal(reads, 3, 'The catalog is checked only after the workflow closes the issue.');
      return catalog([entryFor(issue)]);
    }
    assert.equal(path, issuePath);
    return ++reads < 3 ? issue : { ...issue, state: 'closed', state_reason: 'completed' };
  }, { interval: 12, pause: async delay => pauses.push(delay) });
  assert.equal(outcome, 'approved');
  assert.deepEqual(pauses, [12, 12]);
  assert.deepEqual(calls, [issuePath, issuePath, issuePath, catalogPath]);
});

test('an open issue remains pending after the bounded wait and never reports approval', async () => {
  const issue = fixture();
  let reads = 0;
  let pauses = 0;
  const outcome = await waitForApproval(42, await submissionDigest(issue), async path => {
    assert.equal(path, issuePath);
    reads++;
    return issue;
  }, { attempts: 3, pause: async () => { pauses++; } });
  assert.equal(outcome, 'pending');
  assert.equal(reads, 3);
  assert.equal(pauses, 2);
});

test('closing a submission without completion is not approval', async () => {
  const issue = fixture();
  let reads = 0;
  const outcome = await waitForApproval(42, await submissionDigest(issue), async path => {
    assert.equal(path, issuePath);
    reads++;
    return { ...issue, state: 'closed', state_reason: 'not_planned' };
  }, { pause: noPause });
  assert.equal(outcome, 'closed');
  assert.equal(reads, 1);
});

test('a closed issue without its own catalog entry is not reported as approved', async () => {
  const issue = fixture();
  await assert.rejects(() => waitForApproval(42, expectedDigest, async path => {
    return path === issuePath
      ? { ...issue, state: 'closed', state_reason: 'completed' }
      : catalog([{ issue: 43, name: 'Another theme' }]);
  }), /not found in the collection/);
});

test('changed reviewed content stops polling before any collection check', async () => {
  const issue = fixture();
  let reads = 0;
  await assert.rejects(() => waitForApproval(42, expectedDigest, async path => {
    assert.equal(path, issuePath);
    reads++;
    return { ...issue, body: issue.body + '\nChanged colors.' };
  }, { pause: noPause }), /changed during approval/);
  assert.equal(reads, 1);
});

test('a request failure is passed back without retrying or writing anything', async () => {
  const issue = fixture();
  const error = new Error('Connection interrupted.');
  let calls = 0;
  await assert.rejects(() => waitForApproval(42, expectedDigest, async (path, options) => {
    assert.equal(path, issuePath);
    assert.equal(options, undefined);
    calls++;
    throw error;
  }, { pause: noPause }), value => value === error);
  assert.equal(calls, 1);
});

test('the GitHub catalog can contain UTF-8 names and wrapped base64 content', async () => {
  const issue = fixture({ name: 'Crème de lune', creator: '月の読者' });
  const digest = await submissionDigest(issue);
  const file = catalog([entryFor(issue)]);
  file.content = file.content.match(/.{1,16}/g).join('\n');
  assert.equal(await waitForApproval(42, digest, async path => path === issuePath
    ? { ...issue, state: 'closed', state_reason: 'completed' } : file,
  { pause: noPause }), 'approved');
});

test('an unreadable catalog response never proves approval', async () => {
  const issue = fixture();
  await assert.rejects(() => waitForApproval(42, expectedDigest, async path => path === issuePath
    ? { ...issue, state: 'closed', state_reason: 'completed' }
    : { encoding: 'none', content: '' }, { pause: noPause }), /could not be checked/);
});

test('an older palette for the same issue does not confirm the reviewed version', async () => {
  const issue = fixture();
  const olderEntry = entryFor(issue);
  olderEntry.theme.accent.darkColor.red = .123456;
  await assert.rejects(() => waitForApproval(42, expectedDigest, async path => path === issuePath
    ? { ...issue, state: 'closed', state_reason: 'completed' }
    : catalog([olderEntry]), { pause: noPause }), /does not match the reviewed submission/);
});

test('equivalent catalog data confirms approval regardless of object key order', async () => {
  const issue = fixture();
  function reverseKeys(value) {
    if (Array.isArray(value)) return value.map(reverseKeys);
    if (value && typeof value === 'object') {
      return Object.fromEntries(Object.entries(value).reverse().map(([key, item]) => [key, reverseKeys(item)]));
    }
    return value;
  }
  const reordered = reverseKeys(entryFor(issue));
  assert.equal(await waitForApproval(42, expectedDigest, async path => path === issuePath
    ? { ...issue, state: 'closed', state_reason: 'completed' }
    : catalog([reordered]), { pause: noPause }), 'approved');
});
