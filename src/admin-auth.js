import { maintainer } from './submissions.js';
import { saveAdminToken, unlockAdminToken, forgetSavedAdmin } from './saved-login.js';

/* ==============================
   VERIFIED ADMIN SESSION
   ============================== */

export class AdminAccess {
  #token = '';
  #generation = 0;

  constructor({ request = fetch, storage } = {}) {
    this.request = request;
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
    let response;
    try {
      response = await this.request('https://api.github.com/user', { cache: 'no-store',
        headers: { Accept: 'application/vnd.github+json', Authorization: `Bearer ${token}` } });
    } catch { throw new Error('Could not connect to GitHub. Check your connection and try again.'); }
    this.checkCurrent(generation);
    if (response.status === 401) throw new Error('The GitHub token is expired or invalid. Forget this device and set it up with a new token.');
    if (!response.ok) throw new Error(`GitHub could not verify access (${response.status}). Try again later.`);
    const user = await response.json();
    this.checkCurrent(generation);
    if (user.login?.toLowerCase() !== maintainer.toLowerCase()) throw new Error('Only the ChimeraGaming GitHub account can approve submissions.');
    return user;
  }

  async remember(password, candidate) {
    this.cancel();
    const generation = this.#generation;
    if (typeof candidate !== 'string' || !candidate.trim()) throw new Error('Enter a GitHub token.');
    candidate = candidate.trim();
    const user = await this.verify(candidate, generation);
    await saveAdminToken(password, candidate, this.storage, () => generation === this.#generation);
    this.checkCurrent(generation);
    this.#token = candidate;
    return user;
  }

  async login(username, password) {
    this.cancel();
    const generation = this.#generation;
    const candidate = await unlockAdminToken(username, password, this.storage);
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
