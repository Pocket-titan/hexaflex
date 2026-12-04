#!/usr/bin/env bash
# Builds the static P2P site and publishes it to GitHub Pages (the gh-pages branch).
#
# - Builds locally, so the TURN_* credentials come from your .env (obfuscated into the bundle) and never
#   need to be stored in GitHub.
# - Each deploy is one fresh commit, force-pushed: the gh-pages branch only ever holds the current build.
# - BASE_PATH defaults to /<repo-name>/ (a project site at https://<user>.github.io/<repo>/).
#
# Usage: bun run deploy            (or: REMOTE=origin BASE_PATH=/hexaflex/ scripts/deploy-pages.sh)
set -euo pipefail
cd "$(dirname "$0")/.."

REMOTE="${REMOTE:-origin}"
REMOTE_URL="$(git remote get-url --push "$REMOTE")"
REPO_NAME="$(basename -s .git "$REMOTE_URL")"
export BASE_PATH="${BASE_PATH:-/$REPO_NAME/}"
SOURCE_REV="$(git rev-parse --short HEAD)$(git diff --quiet HEAD -- . ':!packages/client/dist' || echo '-dirty')"

if [ -z "${TURN_URLS:-}" ] && ! grep -q '^TURN_URLS=.' .env 2>/dev/null; then
  echo "⚠️  No TURN_URLS configured: players on VPNs or strict networks won't be able to connect." >&2
fi

echo "Building for ${BASE_PATH} (source ${SOURCE_REV})…"
bun run build:pages >/dev/null

DIST="packages/client/dist"
cd "$DIST"
rm -rf .git
git init -q -b gh-pages
git add -A
git commit -q -m "${DEPLOY_MESSAGE:-Deploy ${SOURCE_REV}}"
git push -q -f "$REMOTE_URL" gh-pages
rm -rf .git

echo "✅ Pushed to ${REMOTE}/gh-pages. GitHub Pages will update in a minute or two."
