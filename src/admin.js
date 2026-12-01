import { checkGitHubConnection, requestGitHub } from './github-connection.js';
import { AdminAccess } from './admin-auth.js';
import { hasSavedAdmin } from './saved-login.js';
import { apiRoot, repository, maintainer, parseSubmission, submissionDigest, approvalCommand } from './submissions.js';
import { pendingIssues } from './pending.js';
import { waitForApproval } from './admin-review.js';
import { previewMarkup } from './preview.js';
import { roles, colorCss } from './theme.js';

/* ==============================
   ADMIN REVIEW
   ============================== */

const $ = selector => document.querySelector(selector);
const access = new AdminAccess();
let loginAttempt = 0;
let authBusy = false;
let reviewed;
let digest;
let valid = false;
let busy = false;
let refreshing = false;
const pendingApprovals = new Map();
let decision = '';
let reviewSequence = 0;
let refreshSequence = 0;

function message(text) { $('#review-status').textContent = text; }
function actions() {
  const waiting = pendingApprovals.has(reviewed?.number) && pendingApprovals.get(reviewed.number) === digest;
  $('#approve-theme').disabled = !access.token || !valid || busy || refreshing || waiting;
  $('#reject-theme').disabled = !access.token || !reviewed || busy || refreshing || waiting;
  $('#review-choice').disabled = busy || refreshing || !$('#review-choice').options.length;
  $('#refresh-review').disabled = busy || refreshing;
  $('#approve-theme').textContent = busy && decision === 'approve' ? 'Approving...' : waiting ? 'Approval pending' : 'Approve theme';
  $('#reject-theme').textContent = busy && decision === 'reject' ? 'Rejecting...' : 'Reject submission';
}

async function github(path, options = {}) {
  const credential = access.token;
  const response = await requestGitHub(`https://api.github.com${path}`, {
    ...options,
    cache: 'no-store',
    headers: { Accept: 'application/vnd.github+json',
      ...(credential ? { Authorization: `Bearer ${credential}` } : {}),
      ...(options.body ? { 'Content-Type': 'application/json' } : {}) }
  });
  if (response.status === 401 && credential && credential === access.token) {
    lockPortal('GitHub access expired. Forget this device and set it up with a new token.');
  }
  if (!response.ok) throw new Error(`GitHub request failed (${response.status}). Check access and try again.`);
  return response.status === 204 ? null : response.json();
}

function renderAppearance(submission, mode, frame) {
  const colors = roles.map(([key]) => `--${key}:${colorCss(submission.theme[key][mode])}`).join(';');
  // Only fixed preview markup and validated numeric colors enter the sandboxed frame.
  frame.srcdoc = `<!doctype html><html><head><link rel="stylesheet" href="styles.css"><style>
    body {margin:0;display:flex;justify-content:center;overflow:hidden;background:transparent}
    .phone {position:relative;flex:none;width:283px;height:604px;${colors};--device-width:393px;--device-height:852px;--device-scale:.7}
    </style></head><body><div class="phone" data-frame="island"><div class="device-screen">${previewMarkup('home', false)}</div></div></body></html>`;
}

async function review(number) {
  const sequence = ++reviewSequence;
  const generation = access.generation;
  const current = () => sequence === reviewSequence && access.generation === generation;
  valid = false;
  reviewed = null;
  actions();
  $('#review-details').hidden = true;
  message('Loading submission...');
  try {
    const issue = await github(`/repos/${repository}/issues/${number}`);
    if (!current()) return;
    const fingerprint = await submissionDigest(issue);
    if (!current()) return;
    reviewed = issue;
    digest = fingerprint;
    if (pendingApprovals.has(issue.number) && (issue.state !== 'open' || pendingApprovals.get(issue.number) !== digest)) pendingApprovals.delete(issue.number);
    $('#review-name').textContent = issue.title;
    $('#review-credit').textContent = `Submitted by ${issue.user.login}`;
    $('#review-description').textContent = '';
    $('#review-source').href = `https://github.com/${repository}/issues/${issue.number}`;
    $('#review-editor').href = `index.html?submission=${issue.number}`;
    $('#review-light').removeAttribute('srcdoc');
    $('#review-dark').removeAttribute('srcdoc');
    $('#review-details').hidden = false;
    try {
      const submission = parseSubmission(issue);
      $('#review-name').textContent = submission.name;
      $('#review-credit').textContent = `Created by ${submission.creator}. Submitted by ${issue.user.login}.`;
      $('#review-description').textContent = submission.description;
      renderAppearance(submission, 'lightColor', $('#review-light'));
      renderAppearance(submission, 'darkColor', $('#review-dark'));
      valid = true;
      $('#review-validation').textContent = 'Theme data and permission fields are valid. Review the colors and creator credits before approving.';
    } catch (error) { $('#review-validation').textContent = `Cannot approve: ${error.message}`; }
    message(pendingApprovals.has(issue.number)
      ? `Approval for submission #${issue.number} was sent. Check GitHub Actions if it remains pending.`
      : `Reviewing submission #${issue.number}.`);
  } catch (error) { if (current()) message(error.message); }
  if (current()) actions();
}

async function refresh() {
  const sequence = ++refreshSequence;
  const generation = access.generation;
  const current = () => sequence === refreshSequence && access.generation === generation;
  refreshing = true;
  actions();
  try {
    const issues = await pendingIssues();
    if (!current()) return false;
    for (const number of pendingApprovals.keys()) {
      if (!issues.some(issue => issue.number === number)) pendingApprovals.delete(number);
    }
    $('#review-choice').replaceChildren(...issues.map(issue => {
      const option = document.createElement('option');
      option.value = issue.number;
      option.textContent = `#${issue.number} ${issue.title}`;
      return option;
    }));
    $('#review-choice').disabled = !issues.length;
    if (issues.length) {
      const requested = new URLSearchParams(location.search).get('submission');
      if (issues.some(issue => String(issue.number) === requested)) $('#review-choice').value = requested;
      await review($('#review-choice').value);
    } else {
      reviewed = null; valid = false; actions();
      $('#review-details').hidden = true;
      message('No pending submissions.');
    }
    return true;
  } catch (error) { if (current()) message(error.message); return false; }
  finally { if (current()) { refreshing = false; actions(); } }
}

async function decide(approve) {
  if (busy || refreshing || !access.token || !reviewed || (approve && !valid)
    || pendingApprovals.has(reviewed.number)) return;
  const number = reviewed.number;
  const reviewedDigest = digest;
  const generation = access.generation;
  const current = () => access.token && access.generation === generation;
  // A logout can finish while a request is in flight. Never continue with a
  // write, progress update, or refresh from the old session afterward.
  const request = async (path, options) => {
    if (!current()) throw new Error('Review cancelled.');
    const result = await github(path, options);
    if (!current()) throw new Error('Review cancelled.');
    return result;
  };
  busy = true;
  decision = approve ? 'approve' : 'reject';
  actions();
  message(`${approve ? 'Approving' : 'Rejecting'} submission #${number}...`);
  try {
    const latest = await request(`/repos/${repository}/issues/${number}`);
    const latestDigest = await submissionDigest(latest);
    if (!current()) return;
    if (latest.state !== 'open' || latestDigest !== reviewedDigest) {
      await review(number);
      throw new Error('The submission changed. Review it again before deciding.');
    }
    if (!current()) return;
    if (approve) {
      parseSubmission(latest);
      await request(`/repos/${repository}/issues/${number}/comments`, {
        method: 'POST', body: JSON.stringify({ body: approvalCommand(reviewedDigest) })
      });
      pendingApprovals.set(number, reviewedDigest);
      message(`Approving submission #${number}. Waiting for GitHub to add it to the collection...`);
      const outcome = await waitForApproval(number, reviewedDigest, request);
      if (!current()) return;
      if (outcome !== 'pending') pendingApprovals.delete(number);
      if (outcome === 'approved') {
        try { localStorage.setItem('paperback-theme-editor-ui.community-updated.v1', String(Date.now())); }
        catch { /* An open editor also checks for new presets when it regains focus. */ }
      }
      const refreshed = await refresh();
      if (!current()) return;
      const result = outcome === 'approved'
        ? `Submission #${number} approved and added to the collection. The live site updates after its Pages build.`
        : outcome === 'closed'
          ? `Submission #${number} was closed without approval.`
          : `Approval for submission #${number} was sent and is still pending. Check GitHub Actions; do not submit it again.`;
      message(result + (refreshed ? ' Submissions refreshed.' : ' The list could not refresh. Try Refresh submissions.'));
    } else {
      await request(`/repos/${repository}/issues/${number}`, {
        method: 'PATCH', body: JSON.stringify({ state: 'closed', state_reason: 'not_planned' })
      });
      const refreshed = await refresh();
      if (!current()) return;
      message(`Submission #${number} rejected and closed.`
        + (refreshed ? ' Submissions refreshed.' : ' The list could not refresh. Try Refresh submissions.'));
    }
  } catch (error) {
    const sent = pendingApprovals.has(number);
    if (current() && sent) await refresh();
    if (current()) message(error.message + (sent
      ? ' Approval was already sent. Check GitHub Actions before retrying.' : ''));
  } finally { busy = false; decision = ''; actions(); }
}

$('#review-choice').addEventListener('change', () => review($('#review-choice').value));
$('#refresh-review').addEventListener('click', refresh);
$('#approve-theme').addEventListener('click', () => decide(true));
$('#reject-theme').addEventListener('click', () => decide(false));

/* ==============================
   SAVED DEVICE SIGN-IN
   ============================== */

function clearSecretFields() {
  for (const id of ['local-password', 'setup-token', 'setup-password', 'setup-confirm']) $(`#${id}`).value = '';
}

function setAuthBusy(value) {
  authBusy = value;
  $('#local-login-button').disabled = value;
  $('#save-device-login').disabled = value;
}

function showLogin() {
  $('#portal-content').hidden = true;
  $('#local-login').hidden = false;
  try {
    const saved = hasSavedAdmin();
    $('#local-login-form').hidden = !saved;
    $('#admin-setup-form').hidden = saved;
    $('#forget-device').hidden = !saved;
  } catch {
    $('#local-login-form').hidden = true;
    $('#admin-setup-form').hidden = false;
    $('#forget-device').hidden = false;
    $('#local-login-status').textContent = 'Browser storage is unavailable. Allow storage for this site to save an Admin login.';
  }
}

function lockPortal(text = '') {
  loginAttempt++;
  access.cancel();
  pendingApprovals.clear();
  reviewSequence++;
  refreshSequence++;
  refreshing = false;
  clearSecretFields();
  setAuthBusy(false);
  $('#admin-identity').textContent = 'Not signed in.';
  $('#local-login-status').textContent = text;
  actions();
  showLogin();
}

async function openPortal(user) {
  $('#local-login').hidden = true;
  $('#portal-content').hidden = false;
  $('#admin-identity').textContent = `Signed in as ${user.login}.`;
  $('#refresh-review').focus();
  await refresh();
}

$('#admin-setup-form').addEventListener('submit', async event => {
  event.preventDefault();
  if (authBusy) return;
  const password = $('#setup-password').value;
  const confirmation = $('#setup-confirm').value;
  const candidate = $('#setup-token').value;
  if (password !== confirmation) {
    $('#local-login-status').textContent = 'The passwords do not match. Enter the setup details again.';
    return;
  }
  if (password.trim().length < 12 || password.length > 256) {
    $('#local-login-status').textContent = 'Choose a private password with 12 to 256 characters.';
    return;
  }
  const attempt = ++loginAttempt;
  setAuthBusy(true);
  $('#local-login-status').textContent = 'Checking GitHub access and saving an encrypted login...';
  try {
    const user = await access.remember(password, candidate);
    if (attempt !== loginAttempt) return;
    $('#local-login-status').textContent = '';
    clearSecretFields();
    await openPortal(user);
  } catch (error) {
    if (attempt === loginAttempt) {
      $('#local-login-status').textContent = error.message;
      if (error.code === 'network' || error.code === 'timeout') $('#github-connection-help').open = true;
    }
  } finally { if (attempt === loginAttempt) setAuthBusy(false); }
});

$('#local-login-form').addEventListener('submit', async event => {
  event.preventDefault();
  if (authBusy) return;
  const username = $('#local-username').value;
  const password = $('#local-password').value;
  clearSecretFields();
  const attempt = ++loginAttempt;
  setAuthBusy(true);
  $('#local-login-status').textContent = 'Unlocking Admin and checking GitHub access...';
  try {
    const user = await access.login(username, password);
    if (attempt !== loginAttempt) return;
    $('#local-login-status').textContent = '';
    clearSecretFields();
    await openPortal(user);
  } catch (error) {
    if (attempt === loginAttempt) {
      $('#local-login-status').textContent = error.message;
      if (error.code === 'network' || error.code === 'timeout') $('#github-connection-help').open = true;
    }
  } finally { if (attempt === loginAttempt) setAuthBusy(false); }
});

function forgetDevice() {
  if (!window.confirm('Remove the saved Admin login from this browser? You will need a GitHub token to set it up again.')) return;
  lockPortal();
  try {
    access.forget();
    showLogin();
    $('#local-login-status').textContent = 'Saved login removed. Your theme drafts are unchanged.';
  } catch { $('#local-login-status').textContent = 'The saved login could not be removed. Check browser storage settings.'; }
}

$('#forget-device').addEventListener('click', forgetDevice);
$('#forget-portal').addEventListener('click', forgetDevice);
$('#local-logout').addEventListener('click', () => lockPortal());
window.addEventListener('pagehide', () => lockPortal());
window.addEventListener('pageshow', event => { if (event.persisted) lockPortal(); });
showLogin();

$('#check-github').addEventListener('click', async () => {
  const button = $('#check-github');
  button.disabled = true;
  $('#github-connection-status').textContent = 'Checking the GitHub API without sending a token...';
  try { $('#github-connection-status').textContent = await checkGitHubConnection(); }
  catch (error) { $('#github-connection-status').textContent = error.message
    + ' Try the connection-test link in this browser. If it fails too, check your network or browser request-blocking settings.'; }
  finally { button.disabled = false; }
});
