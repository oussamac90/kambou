#!/usr/bin/env bash
# Prepare a branded Kambou Xcode project from an unmodified upstream Nextcloud release.
#
#   ios/prepare.sh                  # uses ios.upstream_ref from brand/brand.json
#   ios/prepare.sh stable-35.3.0    # or any upstream release branch
#
# Then (on macOS): open build/ios-upstream/Nextcloud.xcodeproj, select your
# Apple team (or set ios.development_team in brand.json), Product > Archive.
# Before the first release, register in the Apple developer portal:
#   - App IDs: <bundle_id_prefix>.client and .client.<Extension> for each extension
#   - App Groups: ios.app_group and ios.apps_group
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
REPO="$(python3 -c 'import json,sys;print(json.load(open(sys.argv[1]))["ios"]["upstream_repo"])' "$ROOT/brand/brand.json")"
REF="${1:-$(python3 -c 'import json,sys;print(json.load(open(sys.argv[1]))["ios"]["upstream_ref"])' "$ROOT/brand/brand.json")}"
WORK="$ROOT/build/ios-upstream"

if [ -d "$WORK/.git" ]; then
  git -C "$WORK" fetch --depth 1 origin "$REF"
  git -C "$WORK" checkout -q --force FETCH_HEAD
else
  git clone --depth 1 --branch "$REF" "$REPO" "$WORK"
fi

python3 "$ROOT/tools/kambou.py" ios "$WORK"
echo "[kambou] branded diff vs upstream:"
git -C "$WORK" diff --stat | tail -1
