# Kambou

**Kambou** is an open-source alternative to mainstream cloud storage, built on
[Nextcloud](https://nextcloud.com). This repository holds **only the Kambou brand**
and the tooling that applies it to *unmodified* upstream Nextcloud releases:

| Part | What you get | Upstream |
|---|---|---|
| Web (server) | Theme + theming config, Kambou welcome files | `nextcloud` Docker image (35) |
| Android | `kambou` product flavor (`com.kambou.client`) | [nextcloud/android](https://github.com/nextcloud/android) `stable-35.0.2` |
| iOS | Patched Xcode project (`com.kambou.client`) | [nextcloud/ios](https://github.com/nextcloud/ios) `stable-35.2.2` |
| Landing site | Static site, FR/EN, light/dark | — |

The colors and logo come from [kambou.com](https://kambou.com/):
`#87DD4E` · `#58AD32` · `#3B7926` (primary, AA contrast with white) · wordmark `#3E701C`.

## How the rebranding stays update-proof

Rebranding by forking and editing upstream files means a merge conflict with every
Nextcloud release. Here it works differently:

1. **One source of truth.** All names, colors, URLs and IDs live in
   [`brand/brand.json`](brand/brand.json). The original logo is in `brand/logo/`.
   Every other asset is generated from those two by `tools/build-assets.mjs` into
   `brand/generated/`. The generated files are committed, so building the apps
   doesn't need Node.
2. **Upstream stays pristine.** You build from a clean upstream tag or branch, and
   the brand goes on top through the extension points each project already has:
   - **Web:** the theming app (`occ theming:config`, stored in the DB so upgrades
     keep it) plus a `themes/kambou` folder, mounted read-only. A Docker
     entrypoint hook applies the theming again on every start.
   - **Android:** a Gradle **init script** adds a `kambou` product flavor from
     outside the source tree. Its `setup.xml` holds only the keys we override,
     and Android merges resources key by key, so new upstream options keep their
     defaults. **No upstream file is modified.**
   - **iOS:** upstream puts all branding in `Brand/` and the bundle IDs. A script
     patches only those values (each edit is a regex tied to a known upstream line)
     and always starts from the pristine files, so running it twice gives the
     same result.
3. **Fail loudly, never half-brand.** If an upstream release renames something
   the tool depends on, `tools/kambou.py` stops with a clear error. It never ships
   a half-branded app.
4. **Automated bumps.** A weekly GitHub workflow opens a PR that moves
   `brand.json` to the newest upstream releases and checks that the branding
   still applies.

Updating to a new Nextcloud release means changing `upstream_ref` in
`brand.json` (or merging the bot PR) and rebuilding.

## Quick start

```bash
make server        # renders dist/server (theme, assets, hook, starter files)
cp server/.env.example server/.env   # then set passwords/domains
make server-up     # stock Nextcloud + Kambou branding via docker compose
```

```bash
make android       # clones nextcloud/android at the pinned tag and runs assembleKambouRelease
                   # needs JDK 21 + Android SDK; sign with KAMBOU_KEYSTORE* env vars
make ios           # clones nextcloud/ios at the pinned branch and applies branding
                   # then on macOS: open build/ios-upstream/Nextcloud.xcodeproj → Archive
make landing       # dist/landing, a static site you can host anywhere
make landing-serve # preview on http://localhost:8000
make assets        # regenerate icons/logos after editing brand.json or the logo
```

## Releasing to the stores

`.github/workflows/release.yml` builds a signed Android App Bundle and uploads it to
Google Play, then archives the iOS app and uploads it to App Store Connect/TestFlight.
Signing is automatic: on iOS, Xcode manages certificates using an App Store Connect
API key. Run it from the Actions tab. Each platform skips itself until its secrets
exist. The one-time account and key setup is in [docs/STORE_SETUP.md](docs/STORE_SETUP.md).

## Layout

```
brand/brand.json            single source of truth
brand/logo/                 original logo from kambou.com
brand/generated/            all derived assets (svg, png, ico, Android vectors)
tools/build-assets.mjs      asset generator (Node + Playwright)
tools/kambou.py             applies the brand: server | android | ios | landing
server/                     docker-compose, theme templates, hook, starter files
android/                    init-script template, build.sh
ios/                        prepare.sh, ExportOptions.plist
landing/                    landing-site sources
docs/STORE_SETUP.md         one-time store accounts and secrets
.github/workflows/          verify branding, build APK, weekly upstream bump, store release
```

## Before publishing the apps: checklist

- **Android:** publish under `com.kambou.client`. The flavor is based on upstream
  `generic` (no Google services), so push notifications are off. For push you need
  your own [push proxy](https://github.com/nextcloud/notifications/blob/master/docs/push-v2.md)
  (`urls.push_server`) and a Firebase project.
- **iOS:** the App IDs `com.kambou.client` and `com.kambou.client.*` (one per
  extension) and the App Groups `group.com.kambou.cloud` and `group.com.kambou.apps`
  must be registered, and `ios.development_team` set. Push needs your own push
  proxy too (the Nextcloud one only serves the official apps).
- Fill in the real store URLs in `brand.json` once the listings exist.
- **Licences:** the apps are GPL/AGPL. Publish the source of what you ship
  (this repo plus the upstream tags) and keep the "Powered by Nextcloud"
  attribution. The Nextcloud *logo* is a trademark: this tooling replaces every
  Nextcloud logo asset in the Android flavor and iOS `Brand/` folder.
- **Desktop client:** not rebranded yet. The landing page links to the standard
  Nextcloud desktop client, which works with Kambou.

## Known upstream strings

Some translated UI strings in the apps say "Nextcloud" outright (for example
"Nextcloud Talk"). Most strings use the app name (`%1$s`) and show "Kambou".
Overriding the hard-coded ones would mean forking translations, which goes
against the update-proof approach, so they are left as they are.
