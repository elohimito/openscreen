# Keeping the fork in sync with upstream

| Branch | Role |
|---|---|
| `main` | Clean mirror of `getopenscreen/openscreen` `main`. Never commit to it. |
| `custom` | The fork's customizations. Default branch, so schedules run from it. |
| `sync/upstream` | Head of the one sync pull request into `custom`. Managed by the workflow. |

| File | Role |
|---|---|
| `.github/workflows/fork-upstream-sync.yml` | Daily (06:23 UTC) and manual sync |
| `.github/workflows/fork-ci.yml` | Checks on `custom`, and on each sync merge result |
| `scripts/fork/upstream-sync.sh` | The git and GitHub API logic of the sync |
| `scripts/fork/disable-upstream-workflows.sh` | Turns upstream's workflows off on the fork |

## One-time setup

1. Push `custom` to the fork.
2. **Settings > General > Default branch**: `custom`.
3. **Settings > General > Features**: enable **Issues** (forks have them off; the sync reports
   failures as issues).
4. **Settings > General > Pull Requests**: keep **Allow merge commits** on.
5. **Actions** tab: enable workflows for the fork. (If `gh workflow list` stays empty, turning
   Actions off and on again under **Settings > Actions > General** registers them.)
6. Straight away, disable upstream's workflows (schedules, releases, Discord, Homebrew, store
   publishing and so on would otherwise run here):

   ```sh
   gh auth login                                          # if needed
   scripts/fork/disable-upstream-workflows.sh --dry-run
   scripts/fork/disable-upstream-workflows.sh
   gh workflow enable fork-upstream-sync.yml --repo elohimito/openscreen
   ```

7. **Settings > Actions > General > Workflow permissions**: tick **Allow GitHub Actions to create
   and approve pull requests**. "Read repository contents" can stay as the default permission;
   our workflows ask for what they need, job by job.
8. Optional: the `FORK_SYNC_TOKEN` secret, below.
9. **Actions > Fork - upstream sync > Run workflow** to test.

GitHub switches schedules off in a public repository after 60 days without activity. If the daily
run stops, re-enable it on the Actions tab.

## What a run does

1. **Fast-forward `main`** to upstream `main`, with a plain push. It is never forced. If `main`
   cannot be fast-forwarded, the job fails and opens an issue; nothing is pushed to `main`.
2. **Offer the commits to `custom`** if it is missing any. `sync/upstream` is pointed at the
   upstream commit itself and a PR into `custom` is created or updated. The workflow performs no
   merge and chooses no side, so conflicts show up as conflicts on the PR. The PR lists the
   conflicting files, files changed on both sides, workflow changes and the new commits.
3. **Check the merge result.** Without conflicts, `fork-ci.yml` merges the commit into `custom`
   inside the runner (never pushed) and runs typechecks, lint, i18n check, unit tests, the Vite
   build, Swift tests and a macOS native and app build.
4. **Report** as one comment on the PR (edited in place) and a `fork-sync/merge-check` commit
   status. The run goes red on conflicts or failed checks.

Nothing is ever merged for you.

### The sync branch rules

| State of `sync/upstream` | Action |
|---|---|
| missing | created at upstream |
| behind upstream | fast-forwarded |
| already contains upstream (your resolution) | left alone |
| fully merged into `custom` | moved to upstream (`--force-with-lease`; no commit is lost) |
| has commits found nowhere else, and upstream moved | **left alone**; the PR is marked `[behind upstream]` |

If you close the sync PR without merging, it is not reopened until `sync/upstream` moves.

## Resolving conflicts without losing customizations

```sh
git fetch origin && git fetch upstream
git switch -c resolve-sync origin/sync/upstream
git -c merge.conflictStyle=zdiff3 merge origin/custom
```

For each conflicting file, find out what each side meant before editing:

```sh
base=$(git merge-base origin/custom origin/sync/upstream)
git log -p $base..origin/custom -- path/to/file          # our changes and why
git log -p $base..origin/sync/upstream -- path/to/file   # theirs
```

- Keep both intents. Do not take a whole side (`--ours`, `--theirs`, `-X ...`) unless you have read
  both diffs and one really replaces the other. In this merge "ours" is `sync/upstream`
  (upstream) and "theirs" is `custom`, the reverse of what you might expect.
- `package-lock.json`: resolve `package.json` first, take either lockfile, then run
  `npm install --package-lock-only` and check that our dependencies are still there.
- Locale files: `npm run i18n:check` afterwards.
- Also read the "changed on both sides" files that merged cleanly.

Then verify and push:

```sh
git add -A && git commit
git diff origin/sync/upstream HEAD --stat     # our customizations should all still appear
npm ci && npx tsc --noEmit && npx tsc -p tsconfig.test.json --noEmit && npm run lint && npm test
git push origin HEAD:sync/upstream
```

GitHub's **Resolve conflicts** button is also safe: it commits the resolution to `sync/upstream`,
which the workflow then preserves. Run **Fork - upstream sync** again to check the resolved result.

**Merge the PR with "Create a merge commit". Never "Squash and merge" or "Rebase and merge".**
Those lose the link to upstream, so every later sync offers the same commits again and conflicts
again. Do not rebase `custom` onto `main` for the same reason.

## `main` has diverged

Look first; the issue lists the extra commits.

```sh
git fetch origin && git fetch upstream
git log --oneline upstream/main..origin/main
git branch rescue-main origin/main          # keep a copy
```

If they are your commits, cherry-pick them onto a branch from `custom`. Once nothing you need is
only on `main`, reset the mirror yourself. This is the one deliberate force push, and the workflow
never does it:

```sh
git push --force-with-lease=main:$(git rev-parse origin/main) origin upstream/main:main
```

## Workflow file changes and `FORK_SYNC_TOKEN`

GitHub rejects any push by the automatic `GITHUB_TOKEN` that changes `.github/workflows/`.
Upstream changes its workflows fairly often. When that happens without the secret, the run fails and
an issue says so. You have two choices.

**By hand:** `git fetch upstream && git push origin upstream/main:refs/heads/main`, then run the
sync again. If pushing `sync/upstream` is also refused:
`git push origin upstream/main:refs/heads/sync/upstream` (only if that branch holds no work of
yours; without `--force`, git refuses otherwise).

**With a token:** create a fine-grained personal access token and save it as the Actions secret
`FORK_SYNC_TOKEN`.

| Setting | Value |
|---|---|
| Resource owner | your account |
| Repository access | Only select repositories: your `openscreen` fork |
| Contents | Read and write |
| Workflows | Read and write |
| Metadata | Read (added automatically) |
| Anything else | none |

It is used only for `git push`, in jobs that run no upstream code. PRs are still created with
`GITHUB_TOKEN`. Tokens expire; renew it when the run reports an authentication failure.

**What either choice exposes.** Pushes made by you or by your token, unlike `GITHUB_TOKEN` pushes,
trigger workflows. `main` and `sync/upstream` hold upstream's workflow files, so any of them that
listen for `push` (or `pull_request`, on the sync PR) can run on your fork with whatever
permissions they declare. Disabled workflows stay disabled, but a **newly added** one is enabled
until you run the disable script again. Your fork has none of upstream's secrets; do not add
secrets you would not want such a workflow to reach.

## Security model

- Jobs with a write token (`mirror`, `prepare`, `report`) check out `custom` and run only
  `scripts/fork/upstream-sync.sh`: git plumbing and API calls, no `npm`, no upstream checkout.
- Upstream code runs only in the `checks` jobs: `contents: read`, no secrets, no persisted git
  credentials, no explicit caches. A hostile commit could still misbehave inside that throwaway
  runner, including trying to reach the Actions cache. The release workflow restores no caches.
- A green check is not a review. Read the diff, particularly workflows, dependencies, `electron/`
  and entitlements.

## Branch protection

Not required. If you protect `custom` with required `fork-ci` checks, note that a PR created by
`GITHUB_TOKEN` triggers no workflows, so those checks never appear on the sync PR by themselves.
Require the `fork-sync/merge-check` status instead, or close and reopen the PR to trigger `fork-ci`.

## Later: auto-merging low-risk updates

Not enabled. Run the manual flow for a while first. A sensible definition of low risk, all of:

- no conflicts and `fork-sync/merge-check` is green;
- no file changed on both sides;
- nothing under `.github/`, `electron/`, `crates/`, `scripts/`, and no change to
  `package.json`, `package-lock.json`, `macos.entitlements` or `electron-builder*.json5`.

To add it, put an `automerge` job after `report` in `fork-upstream-sync.yml`, with `contents: write`
and `pull-requests: write`, running no repository code from the merged tree. It should compute the
conditions above from git, confirm `custom` is still at the checked commit, and merge with
`gh api -X PUT repos/$REPO/pulls/$PR/merge -f merge_method=merge -f sha=$HEAD_SHA` (the `sha` field
refuses the merge if the head moved). A merge made with `GITHUB_TOKEN` does not trigger `fork-ci`
on `custom`, so also call it from that run or start it by hand. GitHub's built-in **Allow
auto-merge** is the alternative; it needs branch protection with `fork-sync/merge-check` required,
and that status does not notice `custom` moving after the check.
