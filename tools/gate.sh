#!/usr/bin/env bash
# This repository's gate (AU-3-3): lays the committed tree (HEAD) out into a clean copy of a
# server checkout at one commit and runs the server's gate over it there (npm ci, npm run
# providers, npm run gate: format, lint, knip, types, tests, build). Uncommitted changes are not
# gated. tools/release.sh runs it before tagging and names the server commit in the tag.
#
# Usage: tools/gate.sh
#   OPENPARCELS_SERVER_DIR  a server checkout (default ../open-parcels)
#   OPENPARCELS_SERVER_REF  the server commit to gate against (default: that checkout's HEAD)
# Needs git, tar and the Node version the server asks for (`engines` in its package.json).
set -euo pipefail
IFS=$'\n\t'

repo=$(git rev-parse --show-toplevel)
cd "$repo"

# The pre-commit hook (secrets, personal data) runs only where it is installed: as the hooks path,
# or as the repository's own hooks behind a global hook dispatcher (t3.repoHooksPath).
hooks_path=$(git config --get core.hooksPath || true)
own_hooks=$(git config --get t3.repoHooksPath || true)
if [[ "$hooks_path" != "tools/hooks" && "$own_hooks" != "tools/hooks" ]]; then
  printf 'gate: the pre-commit hook is not installed; run: git config core.hooksPath tools/hooks\n' >&2
  exit 1
fi

server_dir=$(cd "${OPENPARCELS_SERVER_DIR:-../open-parcels}" && pwd)
server_ref=$(git -C "$server_dir" rev-parse --verify "${OPENPARCELS_SERVER_REF:-HEAD}^{commit}")
providers_ref=$(git rev-parse --verify 'HEAD^{commit}')
if [[ -n "$(git status --porcelain --untracked-files=no)" ]]; then
  printf 'gate: uncommitted changes are not gated; gating %s\n' "$providers_ref" >&2
fi

work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
# The server as a checkout of its own (its tools may read git); the providers as released.
git clone --quiet --shared --no-checkout "$server_dir" "$work/server"
git -C "$work/server" checkout --quiet --detach "$server_ref"
mkdir "$work/providers"
git archive "$providers_ref" | tar -x -C "$work/providers"

cd "$work/server"
npm ci --no-audit --no-fund
OPENPARCELS_PROVIDERS_DIR="$work/providers" npm run providers
npm run gate
printf 'gate passed: providers %s on server %s\n' "$providers_ref" "$server_ref"
