# Community review

The public Pending submissions list and Admin Portal read open theme issues
from this repository. Themes remain outside the collection until approved.
GitHub API rate limits can temporarily prevent the queue from loading.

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

## Review and approve

1. Open Admin Portal and choose a submission.
2. Check its light and dark previews, credit, source, and permission statements.
   Use Review all screens in the editor for Home, Library, Search, details, and
   Settings. This uses a separate tab and asks before replacing an edited draft.
3. Create a short-lived fine-grained GitHub token restricted to this repository,
   with Issues read/write permission. Sign in with the ChimeraGaming account.
   The token stays in memory and is sent only to GitHub. Sign out when finished.
4. Choose Approve theme and confirm. The portal posts an approval fingerprint
   to the issue. It does not write source files directly.
5. Check the Approve community theme run in Actions. It validates the fields and
   exact reviewed content, adds `presets/community.json`, and closes the issue.
   If a submission changes after review, approval fails and it must be reviewed again.

Reject submission closes an issue without adding it. It can be reopened on GitHub.
Only ChimeraGaming approvals are accepted by the workflow, regardless of who
can load the public portal. Changing browser controls does not grant permission.

Submission content is treated as data. Theme JSON is parsed and validated, never
executed. Descriptions and names are rendered as text. The preview uses fixed
sample artwork and sandboxed frames. The approval workflow executes only trusted
repository code, not contributor branches, attachments, or issue text.

The owner handles uploading and enabling this workflow. No workflow has been
activated or tested against the live repository as part of local development.
