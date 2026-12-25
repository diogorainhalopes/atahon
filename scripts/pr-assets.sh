#!/usr/bin/env bash
# Upload screenshots or recordings for a pull request and print the Markdown to
# paste into it. Files go to the separate `pr-assets` branch, never to `main`.
#
#   scripts/pr-assets.sh <issue-number> before.png after.png
set -euo pipefail

if [[ $# -lt 2 || ! $1 =~ ^[0-9]+$ ]]; then
  echo "Usage: $0 <issue-number> <image>..." >&2
  exit 1
fi
issue=$1
shift

branch=pr-assets
repo=$(gh repo view --json nameWithOwner --jq .nameWithOwner)
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
# A private index keeps the caller's branch and staged files untouched.
export GIT_INDEX_FILE="$work/index"

parent=()
if git ls-remote --exit-code --heads origin "$branch" >/dev/null; then
  git fetch --quiet origin "$branch"
  tip=$(git rev-parse FETCH_HEAD)
  git read-tree "$tip"
  parent=(-p "$tip")
fi

paths=()
for file in "$@"; do
  name=$(basename "$file")
  case "${name,,}" in
    *.png | *.jpg | *.jpeg | *.webp | *.gif) ;;
    *) echo "Not an image: $file" >&2; exit 1 ;;
  esac
  path="$issue/${name//[^A-Za-z0-9._-]/-}"
  git update-index --add --cacheinfo "100644,$(git hash-object -w -- "$file"),$path"
  paths+=("$path")
done

commit=$(git commit-tree "$(git write-tree)" "${parent[@]}" -m "Add images for #$issue")
git push --quiet origin "$commit:refs/heads/$branch"

# Link to the commit, so later uploads never change an older pull request.
for path in "${paths[@]}"; do
  label=$(basename "${path%.*}")
  echo "<img src=\"https://raw.githubusercontent.com/$repo/$commit/$path\" width=\"270\" alt=\"$label\" />"
done
