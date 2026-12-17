#!/bin/sh
# Tags the current commit vX.Y.Z and builds the release tarball attached to the GitHub release.
# Before: node tools/build-bundles.mjs, node tools/package-manifest.mjs X.Y.Z && tools/sign-package <key>, then commit both files.
# Runs tools/gate.sh (the server's gate over this commit) before tagging and names the server
# commit it passed on in the tag message.
# Usage: tools/release.sh <X.Y.Z>   (then: git push origin main vX.Y.Z; gh release create ...)
#   OPENPARCELS_SERVER_DIR / OPENPARCELS_SERVER_REF as for tools/gate.sh.
set -eu
version=${1:?usage: tools/release.sh <X.Y.Z>}
case "$version" in
  [0-9]*.[0-9]*.[0-9]*) ;;
  *) echo "version must be X.Y.Z" >&2; exit 2 ;;
esac
if [ -n "$(git status --porcelain)" ]; then
  echo "working tree is not clean" >&2
  exit 1
fi
# Every provider's bundle must be built from the committed sources (needs a server checkout's esbuild:
# OPENPARCELS_SERVER_DIR, default ../open-parcels).
node tools/build-bundles.mjs --check
# The signed package manifest must be of this version and match the files (tools/package-manifest.mjs,
# then tools/sign-package, committed before the release).
grep -q "\"version\": \"$version\"" open-parcels-package.json || { echo "open-parcels-package.json is not $version" >&2; exit 1; }
committed=$(mktemp)
trap 'rm -f "$committed"' EXIT
cp open-parcels-package.json "$committed"
node tools/package-manifest.mjs "$version" > /dev/null
if ! cmp -s open-parcels-package.json "$committed"; then
  cp "$committed" open-parcels-package.json
  echo "open-parcels-package.json does not match the files" >&2; exit 1
fi
[ -f open-parcels-package.json.sig ] || { echo "open-parcels-package.json is not signed" >&2; exit 1; }
# The server's gate over exactly this commit, against one server commit.
server_dir=$(cd "${OPENPARCELS_SERVER_DIR:-../open-parcels}" && pwd)
server_ref=$(git -C "$server_dir" rev-parse --verify "${OPENPARCELS_SERVER_REF:-HEAD}^{commit}")
OPENPARCELS_SERVER_DIR="$server_dir" OPENPARCELS_SERVER_REF="$server_ref" tools/gate.sh
git tag -a "v$version" -m "open-parcels-providers $version" -m "Gate passed on open-parcels $server_ref."
out="open-parcels-providers-$version.tgz"
git archive --format=tar.gz --prefix=open-parcels-providers/ -o "$out" "v$version"
sha256sum "$out"
