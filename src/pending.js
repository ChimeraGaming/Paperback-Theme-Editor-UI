import { apiRoot } from './submissions.js';

/* ==============================
   PUBLIC REVIEW QUEUE
   ============================== */

export async function pendingIssues(request = fetch) {
  const issues = [];
  const refreshId = Date.now();
  for (let page = 1; page <= 10; page++) {
    let response;
    try {
      response = await request(`${apiRoot}/issues?state=open&per_page=100&page=${page}&_refresh=${refreshId}`, {
        headers: { Accept: 'application/vnd.github+json' }, cache: 'no-store'
      });
    } catch { throw new Error('Could not connect to GitHub. Check your connection and refresh submissions.'); }
    if (!response.ok) throw new Error(response.status === 403 || response.status === 429
      ? 'GitHub request limit reached. Try again later or open the submissions on GitHub.'
      : 'Submissions could not be loaded from GitHub.');
    const batch = await response.json();
    issues.push(...batch.filter(issue => !issue.pull_request && issue.title?.startsWith('[Theme]')));
    if (batch.length < 100) return issues;
  }
  throw new Error('There are too many open issues to show the full queue. Review the list on GitHub.');
}

async function showPending() {
  const list = document.querySelector('#pending-list');
  const status = document.querySelector('#pending-status');
  if (!list) return;
  document.querySelector('#refresh-pending').disabled = true;
  status.textContent = 'Loading pending submissions...';
  list.replaceChildren();
  try {
    const issues = await pendingIssues();
    for (const issue of issues) {
      const row = document.createElement('p');
      const link = document.createElement('a');
      link.href = `admin.html?submission=${issue.number}`;
      link.textContent = `#${issue.number} ${issue.title.slice(7).trim()} by ${issue.user.login}`;
      row.append(link);
      list.append(row);
    }
    status.textContent = issues.length ? `${issues.length} submissions awaiting review.` : 'No pending submissions.';
  } catch (error) { status.textContent = error.message; }
  document.querySelector('#refresh-pending').disabled = false;
}

if (typeof document !== 'undefined' && document.querySelector('#pending-list')) {
  document.querySelector('#refresh-pending').addEventListener('click', showPending);
  showPending();
}
