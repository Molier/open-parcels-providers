#!/bin/sh
# Tags the current commit vX.Y.Z and builds the release tarball the server vendors.
# Before: node tools/build-bundles.mjs, node tools/package-manifest.mjs X.Y.Z && tools/sign-package <key>, then commit both files.
# Usage: tools/release.sh <X.Y.Z>   (then: git push origin main vX.Y.Z; gh release create ...)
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
cp open-parcels-package.json "$committed"
node tools/package-manifest.mjs "$version" > /dev/null
if ! cmp -s open-parcels-package.json "$committed"; then
  mv "$committed" open-parcels-package.json
  echo "open-parcels-package.json does not match the files" >&2; exit 1
fi
rm -f "$committed"
[ -f open-parcels-package.json.sig ] || { echo "open-parcels-package.json is not signed" >&2; exit 1; }
git tag -a "v$version" -m "open-parcels-providers $version"
out="open-parcels-providers-$version.tgz"
git archive --format=tar.gz --prefix=open-parcels-providers/ -o "$out" "v$version"
sha256sum "$out"
