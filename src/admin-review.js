import { repository, submissionDigest, parseSubmission, approvedEntry } from './submissions.js';

/* ==============================
   APPROVAL PROGRESS
   ============================== */

function canonicalJson(value) {
  if (Array.isArray(value)) return value.map(canonicalJson);
  if (!value || typeof value !== 'object') return value;
  return Object.fromEntries(Object.keys(value).sort().map(key => [key, canonicalJson(value[key])]));
}

// The workflow closes an issue after writing the collection. Keep the queue
// visible until that happens, and confirm the entry before reporting success.
export async function waitForApproval(number, digest, request, {
  attempts = 60,
  interval = 3000,
  pause = milliseconds => new Promise(resolve => setTimeout(resolve, milliseconds))
} = {}) {
  for (let attempt = 0; attempt < attempts; attempt++) {
    const issue = await request(`/repos/${repository}/issues/${number}`);
    if (await submissionDigest(issue) !== digest) {
      throw new Error('The submission changed during approval. Review it again before approving the new version.');
    }
    if (issue.state === 'closed') {
      if (issue.state_reason !== 'completed') return 'closed';
      const file = await request(`/repos/${repository}/contents/presets/community.json`);
      if (file.encoding !== 'base64' || typeof file.content !== 'string') {
        throw new Error('The submission closed, but its collection entry could not be checked. Check GitHub Actions.');
      }
      const bytes = Uint8Array.from(atob(file.content.replace(/\s/g, '')), character => character.charCodeAt(0));
      const catalog = JSON.parse(new TextDecoder().decode(bytes));
      const entry = catalog.themes?.find(item => item.issue === number);
      if (!entry) {
        throw new Error('The submission closed, but it was not found in the collection. Check GitHub Actions.');
      }
      const expected = approvedEntry(issue, parseSubmission({ ...issue, state: 'open' }));
      if (JSON.stringify(canonicalJson(entry)) !== JSON.stringify(canonicalJson(expected))) {
        throw new Error('The collection does not match the reviewed submission. Check GitHub Actions.');
      }
      return 'approved';
    }
    if (attempt + 1 < attempts) await pause(interval);
  }
  return 'pending';
}
