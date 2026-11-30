import { readFile } from 'node:fs/promises';
import { repository, parseApprovalEvent, parseSubmission, submissionDigest, approvedEntry } from '../src/submissions.js';

/* ==============================
   MAINTAINER APPROVAL WORKFLOW
   ============================== */

const event = JSON.parse(await readFile(process.env.GITHUB_EVENT_PATH, 'utf8'));
const approvedDigest = parseApprovalEvent(event, process.env.GITHUB_REPOSITORY);
const root = `https://api.github.com/repos/${repository}`;
async function api(path, options = {}) {
  const response = await fetch(root + path, { ...options, headers: {
    Accept: 'application/vnd.github+json', Authorization: `Bearer ${process.env.GITHUB_TOKEN}`,
    'Content-Type': 'application/json'
  } });
  if (!response.ok) throw new Error(`GitHub returned ${response.status}.`);
  return response.status === 204 ? null : response.json();
}
const number = event.issue.number;
const issue = await api(`/issues/${number}`);
if (await submissionDigest(issue) !== approvedDigest) throw new Error('Submission changed after review. Approve the new version from the portal.');
const entry = approvedEntry(issue, parseSubmission(issue));
const repo = await api('');
const file = await api(`/contents/presets/community.json?ref=${encodeURIComponent(repo.default_branch)}`);
const catalog = JSON.parse(Buffer.from(file.content, 'base64').toString('utf8'));
const existing = catalog.themes.find(item => item.issue === number);
if (!existing) {
  catalog.themes.push(entry);
  await api('/contents/presets/community.json', { method: 'PUT', body: JSON.stringify({
    message: `Add approved community theme from issue #${number}`,
    content: Buffer.from(JSON.stringify(catalog, null, 2) + '\n').toString('base64'),
    sha: file.sha, branch: repo.default_branch
  }) });
} else if (JSON.stringify(existing) !== JSON.stringify(entry)) {
  throw new Error('An earlier version of this submission is already approved. Review it manually.');
}
await api(`/issues/${number}/comments`, { method: 'POST', body: JSON.stringify({
  body: 'Approved and added to the community collection. Creator credit and the submitted source are included. Site updates follow the Pages build.'
}) });
await api(`/issues/${number}`, { method: 'PATCH', body: JSON.stringify({ state: 'closed', state_reason: 'completed' }) });
// Token-authored commits do not start push workflows. Branch-based Pages can be rebuilt explicitly.
try { await api('/pages/builds', { method: 'POST' }); }
catch { console.log('Collection updated. A maintainer must run the configured Pages deployment if the branch build is unavailable.'); }
