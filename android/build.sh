#!/usr/bin/env bash
# Build the Kambou Android app from an unmodified upstream Nextcloud release.
#
#   android/build.sh                 # uses android.upstream_ref from brand/brand.json
#   android/build.sh stable-35.1.0   # or any upstream tag/branch
#
# Requirements: JDK 21, Android SDK (ANDROID_HOME) with licences accepted.
# Release signing (optional) uses the standard injected-signing properties:
#   KAMBOU_KEYSTORE, KAMBOU_KEYSTORE_PASSWORD, KAMBOU_KEY_ALIAS, KAMBOU_KEY_PASSWORD
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
REPO="$(python3 -c 'import json,sys;print(json.load(open(sys.argv[1]))["android"]["upstream_repo"])' "$ROOT/brand/brand.json")"
REF="${1:-$(python3 -c 'import json,sys;print(json.load(open(sys.argv[1]))["android"]["upstream_ref"])' "$ROOT/brand/brand.json")}"
WORK="$ROOT/build/android-upstream"

if [ -d "$WORK/.git" ]; then
  git -C "$WORK" fetch --depth 1 origin "$REF"
  git -C "$WORK" checkout -q --force FETCH_HEAD
else
  git clone --depth 1 --branch "$REF" "$REPO" "$WORK"
fi

python3 "$ROOT/tools/kambou.py" android "$WORK"

SIGN=()
if [ -n "${KAMBOU_KEYSTORE:-}" ]; then
  SIGN=(
    "-Pandroid.injected.signing.store.file=$KAMBOU_KEYSTORE"
    "-Pandroid.injected.signing.store.password=$KAMBOU_KEYSTORE_PASSWORD"
    "-Pandroid.injected.signing.key.alias=$KAMBOU_KEY_ALIAS"
    "-Pandroid.injected.signing.key.password=$KAMBOU_KEY_PASSWORD"
  )
fi

cd "$WORK"
./gradlew --init-script "$WORK/kambou-branding/kambou.init.gradle" ${SIGN[@]+"${SIGN[@]}"} "${GRADLE_TASK:-assembleKambouRelease}"
find "$WORK/app/build/outputs" \( -name '*.apk' -o -name '*.aab' \) | sed 's/^/[kambou] built: /'
