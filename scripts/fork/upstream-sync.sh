#!/usr/bin/env bash
# Fork-only: the git/GitHub half of .github/workflows/fork-upstream-sync.yml.
# How it behaves and why: docs/fork/upstream-sync.md.
#
# Usage (from a full-history checkout of `custom` whose `origin` is the fork):
#   upstream-sync.sh mirror    fast-forward origin/main to upstream main
#   upstream-sync.sh prepare   create or update the one sync PR into custom
#   upstream-sync.sh report    publish the merge-check result on that PR
#
# SECURITY: mirror and prepare run with a write token. They only move git objects
# and call the GitHub API. Never add anything here that executes code from the
# upstream tree (npm, node, a checkout of the upstream commit, ...).
#
# Environment:
#   REPO           owner/name of the fork (required)
#   GH_TOKEN       token for API calls (required, read by gh)
#   PUSH_TOKEN     token for git pushes; empty uses whatever git already has
#   HAS_SYNC_PAT   "true" when PUSH_TOKEN is the FORK_SYNC_TOKEN secret
#   UPSTREAM_URL   default https://github.com/getopenscreen/openscreen.git
#   UPSTREAM_SHA   prepare: the upstream commit mirror saw
#   RUN_URL        link to this workflow run

set -euo pipefail

REPO="${REPO:?REPO (owner/name of the fork) is required}"
OWNER="${REPO%%/*}"
UPSTREAM_URL="${UPSTREAM_URL:-https://github.com/getopenscreen/openscreen.git}"
BASE_BRANCH="${BASE_BRANCH:-custom}"
MIRROR_BRANCH="${MIRROR_BRANCH:-main}"
SYNC_BRANCH="${SYNC_BRANCH:-sync/upstream}"
RUN_URL="${RUN_URL:-}"
PUSH_TOKEN="${PUSH_TOKEN:-}"
HAS_SYNC_PAT="${HAS_SYNC_PAT:-false}"

MIRROR_ISSUE="fork-sync: cannot fast-forward ${MIRROR_BRANCH} from upstream"
SYNC_ISSUE="fork-sync: cannot open or update the upstream sync PR"
COMMENT_MARKER="<!-- fork-sync-checks -->"

WORK="$(mktemp -d)"
trap 'rm -rf "$WORK"' EXIT

output() { echo "$1=$2" >>"${GITHUB_OUTPUT:-/dev/null}"; }
summary() { printf '%s\n' "$@" | tee -a "${GITHUB_STEP_SUMMARY:-/dev/null}"; }
error() { echo "::error::$1"; }
short() { printf '%.9s' "$1"; }

fetch_refs() {
	git fetch --quiet --no-tags origin \
		"+refs/heads/${BASE_BRANCH}:refs/remotes/origin/${BASE_BRANCH}"
	git fetch --quiet --no-tags "$UPSTREAM_URL" "+refs/heads/main:refs/remotes/upstream-sync/main"
}

is_ancestor() { git merge-base --is-ancestor "$1" "$2"; }

# git push to origin, authenticated with PUSH_TOKEN. Output goes to $WORK/push.log.
push() {
	local auth=()
	if [ -n "$PUSH_TOKEN" ]; then
		local basic
		basic="$(printf 'x-access-token:%s' "$PUSH_TOKEN" | base64 | tr -d '\n')"
		auth=(-c credential.helper= -c "http.https://github.com/.extraheader=AUTHORIZATION: basic ${basic}")
	fi
	local status=0
	git ${auth[@]+"${auth[@]}"} push "$@" >"$WORK/push.log" 2>&1 || status=$?
	cat "$WORK/push.log"
	return "$status"
}

# Turns the last failed push into an explanation a human can act on.
explain_push_failure() {
	if grep -qiE "workflows?.? permission|workflow.? scope|create or update workflow" "$WORK/push.log"; then
		echo "GitHub rejected the push because it changes files under \`.github/workflows/\`."
		echo "The automatic GITHUB_TOKEN is never allowed to do that."
		echo
		if [ "$HAS_SYNC_PAT" = "true" ]; then
			echo "The \`FORK_SYNC_TOKEN\` secret is set but lacks **Workflows: Read and write** on ${REPO}."
		else
			echo "Either add the optional \`FORK_SYNC_TOKEN\` secret (fine-grained PAT, only this"
			echo "repository, **Contents: Read and write** and **Workflows: Read and write**),"
			echo "or push by hand from your machine:"
			echo
			echo '```sh'
			echo "git fetch upstream"
			echo "git push origin upstream/main:refs/heads/${MIRROR_BRANCH}"
			echo '```'
			echo
			echo "and re-run the workflow. See \`docs/fork/upstream-sync.md\`."
		fi
	elif grep -qiE "authentication failed|invalid username|403|permission .* denied" "$WORK/push.log"; then
		echo "The push was refused for lack of permission."
		if [ "$HAS_SYNC_PAT" = "true" ]; then
			echo "Check that the \`FORK_SYNC_TOKEN\` secret has not expired and covers ${REPO}."
		fi
	else
		echo "The push failed:"
		echo
		echo '```'
		tail -n 20 "$WORK/push.log"
		echo '```'
	fi
}

find_issue() { # <title>: prints the number of the open issue with that title
	TITLE="$1" gh api --paginate "repos/${REPO}/issues?state=open&per_page=100" \
		--jq '.[] | select(.pull_request == null and .title == env.TITLE) | .number' | sed -n 1p
}

# One open issue per title: created the first time, its body replaced afterwards.
upsert_issue() { # <title> <body file>
	local number
	if ! number="$(find_issue "$1")"; then
		error "Could not list issues (are Issues enabled on ${REPO}?). The report is in the run summary."
		return 0
	fi
	if [ -n "$number" ]; then
		gh api -X PATCH "repos/${REPO}/issues/${number}" -F body=@"$2" >/dev/null ||
			error "Could not update issue #${number}."
	else
		gh api -X POST "repos/${REPO}/issues" -f title="$1" -F body=@"$2" >/dev/null ||
			error "Could not open an issue (are Issues enabled on ${REPO}?). The report is in the run summary."
	fi
}

close_issue() { # <title>
	local number
	number="$(find_issue "$1" 2>/dev/null)" || return 0
	[ -n "$number" ] || return 0
	gh api -X PATCH "repos/${REPO}/issues/${number}" -f state=closed >/dev/null || true
}

fail_with_issue() { # <title> <body file>
	{
		echo
		[ -z "$RUN_URL" ] || echo "Run: ${RUN_URL}"
	} >>"$2"
	tee -a "${GITHUB_STEP_SUMMARY:-/dev/null}" <"$2"
	upsert_issue "$1" "$2"
	error "$1"
	exit 1
}

mirror() {
	fetch_refs
	local upstream main
	upstream="$(git rev-parse refs/remotes/upstream-sync/main)"
	# Written first: prepare still runs, from this commit, when mirroring fails.
	output upstream_sha "$upstream"

	if ! git fetch --quiet --no-tags origin "+refs/heads/${MIRROR_BRANCH}:refs/remotes/origin/${MIRROR_BRANCH}"; then
		echo "\`origin/${MIRROR_BRANCH}\` could not be fetched. Create it from upstream main." >"$WORK/body.md"
		fail_with_issue "$MIRROR_ISSUE" "$WORK/body.md"
	fi
	main="$(git rev-parse "refs/remotes/origin/${MIRROR_BRANCH}")"

	if [ "$main" = "$upstream" ]; then
		summary "\`${MIRROR_BRANCH}\` already matches upstream ($(short "$upstream"))."
		close_issue "$MIRROR_ISSUE"
		return 0
	fi

	if ! is_ancestor "$main" "$upstream"; then
		{
			echo "\`${MIRROR_BRANCH}\` is meant to be a clean mirror of upstream, but it can no longer be"
			echo "fast-forwarded. **Nothing was pushed to it.** Either commits were added to"
			echo "\`${MIRROR_BRANCH}\` on this fork, or upstream rewrote its history."
			echo
			echo "- origin/${MIRROR_BRANCH}: \`${main}\`"
			echo "- upstream main: \`${upstream}\`"
			echo
			echo "Commits only on origin/${MIRROR_BRANCH} (up to 30):"
			echo
			echo '```'
			git log --oneline -n 30 "${upstream}..${main}"
			echo '```'
			echo
			echo "To recover, see \"main has diverged\" in \`docs/fork/upstream-sync.md\`."
		} >"$WORK/body.md"
		fail_with_issue "$MIRROR_ISSUE" "$WORK/body.md"
	fi

	# Plain push, never forced: the server refuses anything but a fast-forward.
	if ! push origin "${upstream}:refs/heads/${MIRROR_BRANCH}"; then
		{
			echo "Could not fast-forward \`${MIRROR_BRANCH}\` from $(short "$main") to $(short "$upstream")."
			echo
			explain_push_failure
		} >"$WORK/body.md"
		fail_with_issue "$MIRROR_ISSUE" "$WORK/body.md"
	fi
	summary "Fast-forwarded \`${MIRROR_BRANCH}\` $(short "$main") -> $(short "$upstream")."
	close_issue "$MIRROR_ISSUE"
}

# Files that conflict when <theirs> is merged into <ours>, computed without a
# working tree and without any resolution strategy. Empty output means clean.
conflicts_between() { # <ours> <theirs>
	local status=0
	git -c core.quotePath=false merge-tree --write-tree --name-only --no-messages "$1" "$2" \
		>"$WORK/merge-tree" || status=$?
	case "$status" in
	0) ;;
	1) tail -n +2 "$WORK/merge-tree" ;;
	*)
		echo "git merge-tree $1 $2 failed with ${status}" >&2
		return "$status"
		;;
	esac
}

# A fenced block, capped so the PR body stays under GitHub's size limit. Fenced
# also so that @names and #numbers from upstream notify and link nobody.
block() { # <file> <max lines>
	local total
	total="$(wc -l <"$1" | tr -d ' ')"
	echo '```'
	head -n "$2" "$1" | cut -c1-200
	[ "$total" -le "$2" ] || echo "... and $((total - $2)) more"
	echo '```'
}

write_pr_body() { # <custom> <head> <upstream> <held> <conflict file> <newer conflict file>
	local custom="$1" head="$2" upstream="$3" held="$4" conflicts="$5" newer="$6" base
	base="$(git merge-base "$custom" "$head")"
	git log --no-merges --format='%h %s' "${custom}..${head}" >"$WORK/commits"
	git -c core.quotePath=false diff --name-only "$base" "$custom" | sort >"$WORK/ours"
	git -c core.quotePath=false diff --name-only "$base" "$head" | sort >"$WORK/theirs"
	comm -12 "$WORK/ours" "$WORK/theirs" >"$WORK/overlap"
	git -c core.quotePath=false diff --name-status "$base" "$head" -- .github/workflows .github/actions >"$WORK/workflows"

	echo "Brings upstream \`main\` into \`${BASE_BRANCH}\`. Opened by \`fork-upstream-sync\`; it is never merged automatically."
	echo
	echo "**Merge with \"Create a merge commit\". Never squash or rebase this PR**: that drops the link to"
	echo "upstream and every later sync would offer, and conflict on, the same commits again."
	echo
	echo "- \`${BASE_BRANCH}\`: \`$(short "$custom")\`"
	echo "- \`${SYNC_BRANCH}\`: \`$(short "$head")\`"
	echo "- upstream main: \`$(short "$upstream")\`"
	echo

	if [ "$held" = "true" ]; then
		echo "## Newer upstream commits are NOT in this PR"
		echo
		echo "\`${SYNC_BRANCH}\` holds commits of its own (a conflict resolution, or upstream rewrote history),"
		echo "so the workflow leaves it untouched. Finish and merge this PR (the next run then opens a"
		echo "fresh one), or bring the new commits in yourself:"
		echo
		echo '```sh'
		echo "git fetch origin && git fetch upstream"
		echo "git switch -c resolve-sync origin/${SYNC_BRANCH}"
		echo "git merge upstream/main"
		echo "git push origin HEAD:${SYNC_BRANCH}"
		echo '```'
		if [ -s "$newer" ]; then
			echo
			echo "That merge will conflict in:"
			echo
			block "$newer" 100
		fi
		echo
	fi

	if [ -s "$conflicts" ]; then
		echo "## Conflicts with \`${BASE_BRANCH}\`"
		echo
		block "$conflicts" 200
		echo
		echo "Tests were not run: there is no merge result to test. Resolve on your machine, keeping both"
		echo "sides' intent (details in \`docs/fork/upstream-sync.md\`):"
		echo
		echo '```sh'
		echo "git fetch origin"
		echo "git switch -c resolve-sync origin/${SYNC_BRANCH}"
		echo "git merge origin/${BASE_BRANCH}     # resolve, then git add + git commit"
		echo "npm ci && npx tsc --noEmit && npm test"
		echo "git push origin HEAD:${SYNC_BRANCH}"
		echo '```'
	else
		echo "## No textual conflicts"
		echo
		echo "The result of the test and build checks is posted as a comment and as the"
		echo "\`fork-sync/merge-check\` status."
	fi
	echo

	if [ -s "$WORK/overlap" ]; then
		echo "## Files changed on both sides (review these)"
		echo
		echo "Git can merge these cleanly and still get the meaning wrong."
		echo
		block "$WORK/overlap" 150
		echo
	fi
	if [ -s "$WORK/workflows" ]; then
		echo "## Upstream changed workflows or actions"
		echo
		echo "Read these before merging. A newly added workflow is enabled by default: run"
		echo "\`scripts/fork/disable-upstream-workflows.sh\` again after merging."
		echo
		block "$WORK/workflows" 80
		echo
	fi
	echo "## Upstream commits ($(wc -l <"$WORK/commits" | tr -d ' '), merges omitted)"
	echo
	block "$WORK/commits" 80
	[ -z "$RUN_URL" ] || printf '\nRun: %s\n' "$RUN_URL"
}

prepare() {
	local upstream="${UPSTREAM_SHA:?UPSTREAM_SHA is required}" custom missing
	fetch_refs
	git cat-file -e "${upstream}^{commit}"
	custom="$(git rev-parse "refs/remotes/origin/${BASE_BRANCH}")"
	output custom_sha "$custom"
	output run_checks false

	missing="$(git rev-list --count "${custom}..${upstream}")"
	if [ "$missing" = "0" ]; then
		summary "\`${BASE_BRANCH}\` already contains upstream $(short "$upstream"). No PR needed."
		close_issue "$SYNC_ISSUE"
		return 0
	fi

	local pr
	pr="$(gh api "repos/${REPO}/pulls?state=open&base=${BASE_BRANCH}&head=${OWNER}:${SYNC_BRANCH}" \
		--jq '.[0].number // empty')"

	# Decide where the sync branch should point. The rule: a commit that exists
	# only on that branch is never discarded.
	local sync="" head="$upstream" held=false line
	line="$(git ls-remote origin "refs/heads/${SYNC_BRANCH}")"
	if [ -n "$line" ]; then
		sync="${line%%[[:space:]]*}"
		git fetch --quiet --no-tags origin "+refs/heads/${SYNC_BRANCH}:refs/remotes/origin/${SYNC_BRANCH}"
		sync="$(git rev-parse "refs/remotes/origin/${SYNC_BRANCH}")"
	fi

	local push_args=()
	if [ -z "$sync" ]; then
		push_args=(origin "${upstream}:refs/heads/${SYNC_BRANCH}")
	elif [ "$sync" = "$upstream" ]; then
		:
	elif is_ancestor "$sync" "$upstream"; then
		push_args=(origin "${upstream}:refs/heads/${SYNC_BRANCH}")
	elif is_ancestor "$upstream" "$sync"; then
		head="$sync"
	elif is_ancestor "$sync" "$custom"; then
		# Everything on the branch is already in custom, so moving it loses nothing.
		# The lease makes the push fail if anyone adds a commit in the meantime.
		push_args=("--force-with-lease=refs/heads/${SYNC_BRANCH}:${sync}" origin "${upstream}:refs/heads/${SYNC_BRANCH}")
	else
		head="$sync"
		held=true
	fi

	if [ "${#push_args[@]}" -gt 0 ] && ! push "${push_args[@]}"; then
		conflicts_between "$custom" "$upstream" >"$WORK/conflicts"
		{
			echo "\`${BASE_BRANCH}\` is missing ${missing} upstream commits (up to \`$(short "$upstream")\`),"
			echo "but \`${SYNC_BRANCH}\` could not be pushed, so there is no up-to-date PR."
			echo
			explain_push_failure
			echo
			if [ -s "$WORK/conflicts" ]; then
				echo "Merging upstream into \`${BASE_BRANCH}\` would conflict in:"
				echo
				block "$WORK/conflicts" 200
			else
				echo "Merging upstream into \`${BASE_BRANCH}\` has no textual conflicts."
			fi
		} >"$WORK/body.md"
		fail_with_issue "$SYNC_ISSUE" "$WORK/body.md"
	fi

	# A PR the owner closed without merging stays closed until its content changes.
	if [ -z "$pr" ]; then
		local declined
		declined="$(HEAD_SHA="$head" gh api --paginate \
			"repos/${REPO}/pulls?state=closed&base=${BASE_BRANCH}&head=${OWNER}:${SYNC_BRANCH}&per_page=100" \
			--jq '.[] | select(.merged_at == null and .head.sha == env.HEAD_SHA) | .number' | sed -n 1p)"
		if [ -n "$declined" ]; then
			summary "PR #${declined} for $(short "$head") was closed without merging; not reopening it." \
				"A new PR is opened when \`${SYNC_BRANCH}\` moves, or reopen that one."
			return 0
		fi
	fi

	conflicts_between "$custom" "$head" >"$WORK/conflicts"
	: >"$WORK/newer"
	if [ "$held" = "true" ]; then
		conflicts_between "$head" "$upstream" >"$WORK/newer"
	fi

	local conflicted=false title
	[ ! -s "$WORK/conflicts" ] || conflicted=true
	title="Sync upstream main into ${BASE_BRANCH} ($(short "$head"))"
	[ "$conflicted" = "false" ] || title="${title} [conflicts]"
	[ "$held" = "false" ] || title="${title} [behind upstream]"
	write_pr_body "$custom" "$head" "$upstream" "$held" "$WORK/conflicts" "$WORK/newer" >"$WORK/pr.md"

	if [ -n "$pr" ]; then
		gh api -X PATCH "repos/${REPO}/pulls/${pr}" -f title="$title" -F body=@"$WORK/pr.md" >/dev/null
	elif ! pr="$(gh api -X POST "repos/${REPO}/pulls" -f title="$title" -f head="$SYNC_BRANCH" \
		-f base="$BASE_BRANCH" -F body=@"$WORK/pr.md" --jq '.number' 2>"$WORK/api.err")"; then
		{
			echo "\`${SYNC_BRANCH}\` is pushed, but the pull request could not be created:"
			echo
			echo '```'
			cat "$WORK/api.err"
			echo '```'
			echo "Check **Settings > Actions > General > Allow GitHub Actions to create and approve pull"
			echo "requests**, or open it by hand:"
			echo "https://github.com/${REPO}/compare/${BASE_BRANCH}...${SYNC_BRANCH}?expand=1"
			echo
			cat "$WORK/pr.md"
		} >"$WORK/body.md"
		fail_with_issue "$SYNC_ISSUE" "$WORK/body.md"
	fi
	close_issue "$SYNC_ISSUE"

	output pr_number "$pr"
	output head_sha "$head"
	output conflicts "$conflicted"
	[ "$conflicted" = "true" ] || output run_checks true

	summary "Sync PR #${pr}: ${title}"
	if [ "$conflicted" = "true" ]; then
		summary "Conflicting files:" "$(block "$WORK/conflicts" 200)"
	fi
}

report() {
	local pr="${PR_NUMBER:?}" head="${HEAD_SHA:?}" custom="${CUSTOM_SHA:?}"
	local state description text
	if [ "${CONFLICTS:-}" = "true" ]; then
		state=failure
		description="Merge conflicts with ${BASE_BRANCH} $(short "$custom")"
		text="**Merge conflicts.** Tests and builds were not run. The conflicting files are listed in the PR description."
	elif [ "${CHECKS_RESULT:-}" = "success" ]; then
		state=success
		description="Checks passed on the merge with ${BASE_BRANCH} $(short "$custom")"
		text="**Tests and build checks passed** on the merge of \`$(short "$head")\` into \`${BASE_BRANCH}\` \`$(short "$custom")\`. This does not replace reviewing the changes."
	else
		state=failure
		description="Checks ${CHECKS_RESULT:-did not run} on the merge with ${BASE_BRANCH} $(short "$custom")"
		text="**Tests or build checks did not pass** (result: ${CHECKS_RESULT:-none}) on the merge of \`$(short "$head")\` into \`${BASE_BRANCH}\` \`$(short "$custom")\`."
	fi
	printf '%s\n%s\n\n%s\n' "$COMMENT_MARKER" "$text" "${RUN_URL:+Run: ${RUN_URL}}" >"$WORK/comment.md"

	# One comment, edited in place, so a daily run does not pile them up.
	local comment
	comment="$(MARKER="$COMMENT_MARKER" gh api --paginate "repos/${REPO}/issues/${pr}/comments?per_page=100" \
		--jq '.[] | select(.user.type == "Bot" and (.body | startswith(env.MARKER))) | .id' | sed -n 1p)"
	if [ -n "$comment" ]; then
		gh api -X PATCH "repos/${REPO}/issues/comments/${comment}" -F body=@"$WORK/comment.md" >/dev/null
	else
		gh api -X POST "repos/${REPO}/issues/${pr}/comments" -F body=@"$WORK/comment.md" >/dev/null
	fi
	gh api -X POST "repos/${REPO}/statuses/${head}" -f state="$state" \
		-f context="fork-sync/merge-check" -f description="$description" \
		${RUN_URL:+-f target_url="$RUN_URL"} >/dev/null

	summary "PR #${pr}: ${description}"
	if [ "$state" != "success" ]; then
		error "${description} (PR #${pr})"
		exit 1
	fi
}

case "${1:-}" in
mirror) mirror ;;
prepare) prepare ;;
report) report ;;
*)
	echo "usage: $0 mirror|prepare|report" >&2
	exit 2
	;;
esac
