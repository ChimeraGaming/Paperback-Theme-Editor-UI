# Community review

The public Pending submissions list and Admin Portal read open theme issues
from this repository. Themes remain outside the collection until approved.
GitHub API rate limits can temporarily prevent the queue from loading.

Each editor visit reloads both preset collections during a ten-second full-screen
intro. Browser Back and Forward also reload the collections while keeping your edits.

An open editor checks the published preset collection when you return to its tab
and every 30 seconds while it is visible. New presets appear in name order without
replacing your current edits. The collection can appear after the approval workflow
finishes and the updated Pages build is published.

## Setup

Upload these files to the default branch, including the submission form and
`.github/workflows/approve-theme.yml`. Enable Issues and GitHub Actions in the
repository. The workflow checks out trusted `main` code. Update that fixed ref
if the default branch is renamed.

The workflow needs Contents, Issues, and Pages write permissions. Repository
policies or protected branches can prevent its write; review the Actions log
and resolve that in GitHub. No access tokens belong in the repository.

Use branch-based GitHub Pages to let the workflow request a Pages rebuild after
adding a theme. If Pages is deployed with a separate Actions workflow, run that
deployment after approval. A commit made with GITHUB_TOKEN does not trigger
another push workflow. A successful approval means the catalog was updated,
not that the latest site build has finished.

## Set up Admin once per browser

1. Open Admin Portal. A browser without saved access shows Remember this device.
2. Create a short-lived fine-grained GitHub token for this repository, with Issues
   read/write permission, using the ChimeraGaming account. Paste it into setup.
3. Choose and confirm a private password of at least 12 characters. This replaces
   the old built-in screen password; it is not written into the source files.
4. Choose Save login on this device. The portal verifies the token's GitHub account
   before saving it encrypted in this browser.

On later visits, enter **Admin** and your chosen password. You do not need to
paste the token again unless it expires, is revoked, you clear browser data, or
you use a different browser/site address. Use Forget this device to remove the
saved credential and repeat setup. Theme drafts are left alone.

The token is encrypted with AES-GCM using a random salt and IV. The key comes
from your password with PBKDF2-SHA-256 (600,000 iterations). Only the encrypted
record is saved in browser storage; passwords and plaintext tokens are not.
The unlocked token stays in memory and is sent only to GitHub. Log out, refresh,
or leaving the page clears the unlocked session. An unfinished sign-in cannot
restore access after logging out or forgetting the saved login.

Use a trusted personal browser and a private password. Encryption does not
protect a token while the portal is unlocked or from malicious code running
on the same site. The public site and repository contain no admin credential.

## Review and approve

1. Log in as Admin and choose a pending submission. The token's GitHub identity
   is checked on every login; only ChimeraGaming may approve or reject.
2. Check its light and dark previews, credit, source, and permission statements.
   Use Review all screens in the editor for Home, Library, Search, details, and
   Settings. This uses a separate tab and asks before replacing an edited draft.
3. Choose Approve theme. It acts immediately, without a confirmation popup. The
   portal posts an approval fingerprint and shows progress while GitHub Actions
   checks the reviewed content, updates `presets/community.json`, and closes the issue.
4. The portal checks the new collection entry, refreshes submissions, and opens the
   next pending theme. The live site follows its Pages build. If approval stays
   pending or cannot be checked, inspect the Approve community theme run in Actions.
   Do not send another approval while that request is processing. A changed
   submission must be reviewed again.

Reject submission also acts immediately. It closes the issue without adding the
theme, then refreshes submissions. The issue can be reopened on GitHub.
Only ChimeraGaming approvals are accepted by the workflow, regardless of who
can load the public portal. Changing browser controls does not grant permission.

Submission content is treated as data. Theme JSON is parsed and validated, never
executed. Descriptions and names are rendered as text. The preview uses fixed
sample artwork and sandboxed frames. The approval workflow executes only trusted
repository code, not contributor branches, attachments, or issue text.

The owner handles uploading and enabling this workflow. No workflow has been
activated or tested against the live repository as part of local development.

## Connection problems

Connection help on the login page includes a token-free GitHub API check.
A normal invalid or expired token produces HTTP 401. A connection failure means
no readable response reached the app; it can also be caused by network filtering
or a browser extension. Broken token pastes are checked separately before sending.
Setup keeps masked fields filled after a failed attempt, so retrying does not
require copying everything again. Credentials are cleared on success or logout.
The connection check never sends the token, and no third-party proxy is used.

The local development server allows API connections only to itself and
`https://api.github.com` in its security policy. Older local server versions
allowed only same-site requests, which blocked both the queue and token setup.
Restart the development server after updating `serve.mjs`.

The login request keeps the browser fetch calling context intact. Earlier
versions invoked fetch as an AdminAccess method, causing a browser Illegal
invocation error that was incorrectly reported as a connection problem.
