import { normalizeGitHubToken, requestGitHub } from './github-connection.js';
import { maintainer } from './submissions.js';
import { saveAdminToken, unlockAdminToken, forgetSavedAdmin } from './saved-login.js';

/* ==============================
   VERIFIED ADMIN SESSION
   ============================== */

export class AdminAccess {
  #token = '';
  #generation = 0;

  constructor({ request = fetch, storage } = {}) {
    // Native fetch cannot be called with an AdminAccess instance as its receiver.
    this.request = (...args) => request(...args);
    this.storage = storage;
  }

  get token() { return this.#token; }
  get generation() { return this.#generation; }

  cancel() {
    this.#generation++;
    this.#token = '';
  }

  checkCurrent(generation) {
    if (generation !== this.#generation) throw new Error('Sign-in was cancelled.');
  }

  async verify(token, generation) {
    const response = await requestGitHub('https://api.github.com/user', { cache: 'no-store',
      headers: { Accept: 'application/vnd.github+json', Authorization: `Bearer ${token}` } }, this.request);
    this.checkCurrent(generation);
    if (response.status === 401) throw new Error('The GitHub token is expired or invalid. Forget this device and set it up with a new token.');
    if (!response.ok) throw new Error(`GitHub could not verify access (${response.status}). Try again later.`);
    let user;
    try { user = await response.json(); }
    catch { throw new Error('GitHub returned an unreadable response. Check for a network sign-in or filtering page.'); }
    this.checkCurrent(generation);
    if (user.login?.toLowerCase() !== maintainer.toLowerCase()) throw new Error('Only the ChimeraGaming GitHub account can approve submissions.');
    return user;
  }

  async remember(password, candidate) {
    this.cancel();
    const generation = this.#generation;
    candidate = normalizeGitHubToken(candidate);
    const user = await this.verify(candidate, generation);
    await saveAdminToken(password, candidate, this.storage, () => generation === this.#generation);
    this.checkCurrent(generation);
    this.#token = candidate;
    return user;
  }

  async login(username, password) {
    this.cancel();
    const generation = this.#generation;
    const candidate = normalizeGitHubToken(await unlockAdminToken(username, password, this.storage));
    this.checkCurrent(generation);
    const user = await this.verify(candidate, generation);
    this.checkCurrent(generation);
    this.#token = candidate;
    return user;
  }

  forget() {
    this.cancel();
    forgetSavedAdmin(this.storage);
  }
}
