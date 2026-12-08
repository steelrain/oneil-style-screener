#!/usr/bin/env bash
# Rebuild web/ and publish web/dist to the gh-pages branch.
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
BRANCH="${PAGES_BRANCH:-gh-pages}"

cd "$ROOT/web"
npm ci
npm run build

DEPLOY="$(mktemp -d)"
cleanup() { rm -rf "$DEPLOY"; }
trap cleanup EXIT

cp -a "$ROOT/web/dist/." "$DEPLOY/"
touch "$DEPLOY/.nojekyll"
test -f "$DEPLOY/data/leaders.json"
test -f "$DEPLOY/data/prices/QCOM.json"
test -f "$DEPLOY/index.html"

cd "$DEPLOY"
git init -b "$BRANCH"
git add -A
GIT_AUTHOR_NAME="${GIT_AUTHOR_NAME:-Cursor}" \
GIT_AUTHOR_EMAIL="${GIT_AUTHOR_EMAIL:-noreply@cursor.com}" \
GIT_COMMITTER_NAME="${GIT_COMMITTER_NAME:-Cursor}" \
GIT_COMMITTER_EMAIL="${GIT_COMMITTER_EMAIL:-noreply@cursor.com}" \
  git commit -m "Deploy viewer to GitHub Pages"

git remote add origin "https://github.com/steelrain/oneil-style-screener.git"
if [[ -n "${GITHUB_TOKEN:-}" ]]; then
  # git -c splits this key on "://", so the header never gets set and push asks for a username.
  auth="$(printf 'x-access-token:%s' "${GITHUB_TOKEN}" | base64 -w 0)"
  git config http.https://github.com/.extraheader "AUTHORIZATION: basic ${auth}"
  GIT_TERMINAL_PROMPT=0 git -c credential.helper= push --force origin "HEAD:${BRANCH}"
else
  git -c credential.helper='!gh auth git-credential' \
    push --force origin "HEAD:${BRANCH}"
fi

echo "pushed ${BRANCH}"
