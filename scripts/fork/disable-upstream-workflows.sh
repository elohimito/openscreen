#!/usr/bin/env bash
# Disables, on the fork, every workflow that is not one of ours (fork-*.yml).
# Upstream's workflow files stay untouched, so they never cause merge conflicts.
# Disabling is a repository setting; undo with `gh workflow enable <file>`.
#
# Usage: scripts/fork/disable-upstream-workflows.sh [--dry-run] [owner/repo]
#   owner/repo defaults to the `origin` remote.
#
# Run it after Actions is enabled on the fork, and again whenever upstream adds a
# workflow: new ones start out enabled. Needs `gh auth login`.

set -euo pipefail

DRY_RUN=0
REPO=""
for arg in "$@"; do
	case "$arg" in
	--dry-run) DRY_RUN=1 ;;
	-h | --help)
		sed -n '2,12p' "$0"
		exit 0
		;;
	-*)
		echo "unknown option: $arg" >&2
		exit 2
		;;
	*) REPO="$arg" ;;
	esac
done

# Read from `origin` and always passed explicitly: inside a fork, gh on its own
# may pick the parent repository.
if [ -z "$REPO" ]; then
	url="$(git -C "$(dirname "$0")" remote get-url origin)"
	REPO="$(printf '%s' "$url" | sed -E 's#^(https://[^/]*github\.com/|git@github\.com:|ssh://git@github\.com/)##; s#\.git$##; s#/$##')"
fi
case "$REPO" in
getopenscreen/openscreen)
	echo "refusing to touch the upstream repository" >&2
	exit 1
	;;
*/*) ;;
*)
	echo "could not determine owner/repo (got '${REPO}'); pass it as an argument" >&2
	exit 1
	;;
esac

echo "Repository: ${REPO}"
list="$(gh workflow list --repo "$REPO" --all --limit 200 --json id,path,state \
	--jq '.[] | "\(.id) \(.state) \(.path)"')"
if [ -z "$list" ]; then
	echo "No workflows registered. Enable Actions on the fork (Actions tab), then run this again." >&2
	exit 1
fi

failed=0
while read -r id state path; do
	case "$path" in
	.github/workflows/fork-*) echo "keep      ${path} (${state})" ;;
	.github/workflows/*)
		if [ "$state" != "active" ]; then
			echo "skip      ${path} (already ${state})"
		elif [ "$DRY_RUN" = 1 ]; then
			echo "would disable ${path}"
		elif gh workflow disable "$id" --repo "$REPO"; then
			echo "disabled  ${path}"
		else
			echo "FAILED    ${path}" >&2
			failed=1
		fi
		;;
	*) echo "skip      ${path} (managed by GitHub)" ;;
	esac
done <<<"$list"

cat <<EOF

GitHub only lists workflows it has seen. After upstream adds one, run this again.
Scheduled workflows start disabled on forks; enable ours if needed:
  gh workflow enable fork-upstream-sync.yml --repo ${REPO}
EOF
exit "$failed"
