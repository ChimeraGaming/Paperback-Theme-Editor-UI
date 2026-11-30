import { parseTheme } from './theme.js';

/* ==============================
   COMMUNITY SUBMISSIONS
   ============================== */

export const repository = 'ChimeraGaming/Paperback-Theme-Editor-UI';
export const maintainer = 'ChimeraGaming';
export const apiRoot = `https://api.github.com/repos/${repository}`;

function field(body, heading) {
  const marker = `### ${heading}\n\n`;
  const start = body.indexOf(marker);
  if (start < 0 || body.indexOf(marker, start + marker.length) >= 0) {
    throw new Error(`Missing or duplicate field: ${heading}.`);
  }
  return body.slice(start + marker.length).split('\n### ')[0].trim();
}

export function parseSubmission(issue) {
  if (issue.pull_request || issue.state !== 'open' || !issue.title?.startsWith('[Theme]')) {
    throw new Error('This is not an open theme submission.');
  }
  const body = String(issue.body || '').replace(/\r\n/g, '\n');
  if (body.length > 60000) throw new Error('The submission is too large.');
  const name = field(body, 'Theme name');
  const creator = field(body, 'Creator credit');
  const description = field(body, 'Description and credits');
  for (const [label, text, limit] of [['name', name, 80], ['creator', creator, 160], ['description', description, 4000]]) {
    if (!text || text === '_No response_' || text.length > limit) throw new Error(`Invalid ${label}.`);
  }
  const permissions = field(body, 'Permission and credit');
  for (const statement of [
    'I have permission to submit this theme and have credited any original creators.',
    "I agree to share my contribution under this project's MIT license, with required upstream notices preserved."
  ]) {
    if (!permissions.includes(`- [x] ${statement}`) && !permissions.includes(`- [X] ${statement}`)) {
      throw new Error('Both permission statements must be checked.');
    }
  }
  const raw = field(body, 'Theme JSON');
  const match = /^(`{3,})(?:json)?[ \t]*\n([\s\S]*?)\n\1$/.exec(raw);
  const theme = parseTheme(match ? match[2] : raw);
  return { name, creator, description, theme, issue: issue.number,
    source: `https://github.com/${repository}/issues/${issue.number}` };
}

export async function submissionDigest(issue) {
  // Bind approval to exactly the title, body, author, and issue that were previewed.
  const data = JSON.stringify([issue.number, issue.title, issue.body, issue.user?.login]);
  const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(data));
  return [...new Uint8Array(hash)].map(value => value.toString(16).padStart(2, '0')).join('');
}

export function approvalCommand(digest) {
  if (!/^[a-f0-9]{64}$/.test(digest)) throw new Error('Invalid review fingerprint.');
  return `/approve-theme ${digest}`;
}

export function approvedEntry(issue, submission) {
  const theme = structuredClone(submission.theme);
  theme.presetCredit = { name: submission.name, creator: submission.creator, source: submission.source };
  return { name: submission.name, creator: submission.creator, description: submission.description,
    source: submission.source, issue: issue.number, theme };
}

export function parseApprovalEvent(event, repositoryName) {
  if (repositoryName !== repository || event.repository?.full_name !== repository
    || event.comment?.user?.login?.toLowerCase() !== maintainer.toLowerCase()
    || event.sender?.login?.toLowerCase() !== maintainer.toLowerCase()
    || event.issue?.pull_request || !Number.isSafeInteger(event.issue?.number)
    || event.issue.number < 1) throw new Error('Approval is restricted to the maintainer.');
  const command = /^\/approve-theme ([a-f0-9]{64})$/.exec(String(event.comment.body).trim());
  if (!command) throw new Error('Invalid approval command.');
  return command[1];
}
