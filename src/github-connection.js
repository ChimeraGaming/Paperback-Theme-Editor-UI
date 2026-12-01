/* ==============================
   GITHUB CONNECTION
   ============================== */

export function normalizeGitHubToken(value) {
  if (typeof value !== 'string' || !value.trim()) throw new Error('Enter a GitHub token.');
  const token = value.trim().replace(/^(?:authorization:\s*)?bearer\s+/i, '');
  if (token.length > 4096 || !/^[A-Za-z0-9_.~+/-]+=*$/.test(token)) {
    throw new Error('The token contains spaces, line breaks, quotes, or unsupported characters. Copy the token itself again.');
  }
  return token;
}

export async function requestGitHub(url, options = {}, request = fetch) {
  const target = new URL(url);
  if (target.origin !== 'https://api.github.com' || target.username || target.password) {
    throw new Error('GitHub credentials may only be sent to api.github.com.');
  }
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 20000);
  try {
    return await request(target.href, { ...options, credentials: 'omit', redirect: 'error',
      referrerPolicy: 'no-referrer', signal: controller.signal });
  } catch {
    const error = new Error(controller.signal.aborted
      ? 'GitHub did not respond within 20 seconds. Check the connection and try again.'
      : 'This browser could not reach the GitHub API. Use Check GitHub connection below to narrow down the problem.');
    error.code = controller.signal.aborted ? 'timeout' : 'network';
    throw error;
  } finally { clearTimeout(timer); }
}

export async function checkGitHubConnection(request = fetch) {
  const response = await requestGitHub('https://api.github.com/', {
    cache: 'no-store', headers: { Accept: 'application/json' }
  }, request);
  return response.ok
    ? 'GitHub API is reachable. This check used no token. If setup still fails, check the token for spaces or line breaks, then try a fresh token.'
    : `GitHub replied with HTTP ${response.status}. The connection works, but GitHub is rejecting or limiting requests.`;
}
