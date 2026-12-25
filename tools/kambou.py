#!/usr/bin/env python3
"""Kambou branding tool.

Applies the Kambou brand (brand/brand.json + brand/generated/) on top of
*unmodified* upstream Nextcloud sources. Every edit is:

  * scripted  - nothing is edited by hand in upstream checkouts,
  * anchored  - each change targets a known upstream pattern and FAILS LOUDLY
                if upstream changed, so an update never silently loses branding,
  * idempotent - running it twice gives the same result.

Usage:
  python3 tools/kambou.py server  [--out dist/server]
  python3 tools/kambou.py android <path-to-nextcloud-android-checkout> [--out DIR]
  python3 tools/kambou.py ios     <path-to-nextcloud-ios-checkout>
  python3 tools/kambou.py landing [--out dist/landing]
"""
from __future__ import annotations

import argparse
import json
import re
import shutil
import subprocess
import sys
from pathlib import Path
from string import Template
from xml.sax.saxutils import escape

ROOT = Path(__file__).resolve().parent.parent
BRAND = json.loads((ROOT / "brand" / "brand.json").read_text(encoding="utf-8"))
GEN = ROOT / "brand" / "generated"


class BrandingError(RuntimeError):
    pass


def log(msg: str) -> None:
    print(f"[kambou] {msg}")


def render(template: Path, **extra: str) -> str:
    """Render a $placeholder template with brand values (flattened) + extras."""
    flat: dict[str, str] = {}

    def walk(prefix: str, obj) -> None:
        for k, v in obj.items():
            key = f"{prefix}{k}"
            if isinstance(v, dict):
                walk(f"{key}_", v)
            else:
                flat[key] = str(v)

    walk("", BRAND)
    flat.update(extra)
    return Template(template.read_text(encoding="utf-8")).substitute(flat)


def sub_once(text: str, pattern: str, repl, what: str, flags: int = 0, count: int = 1) -> str:
    """re.subn that requires at least one match; `count=0` replaces all."""
    new, n = re.subn(pattern, repl, text, count=count, flags=flags)
    if n == 0:
        raise BrandingError(f"upstream anchor not found for: {what!r} (pattern {pattern!r}). "
                            "Upstream changed - update tools/kambou.py.")
    return new


def copy(src: Path, dst: Path) -> None:
    dst.parent.mkdir(parents=True, exist_ok=True)
    shutil.copy2(src, dst)


# ---------------------------------------------------------------------------
# Server (Nextcloud web)
# ---------------------------------------------------------------------------
def cmd_server(args) -> None:
    out = Path(args.out).resolve()
    tpl = ROOT / "server" / "templates"
    theme = out / "themes" / BRAND["server"]["theme_dir"]
    if out.exists():
        shutil.rmtree(out)

    # 1. Legacy theme folder: covers strings the theming app cannot change
    #    (entity, footer, docs links, client download links).
    (theme / "core" / "img").mkdir(parents=True)
    (theme / "core" / "css").mkdir(parents=True)
    php = lambda s: s.replace("\\", "\\\\").replace("'", "\\'")  # noqa: E731
    (theme / "defaults.php").write_text(render(
        tpl / "defaults.php.tmpl",
        **{f"php_{k}": php(v) for k, v in {
            "name": BRAND["name"], "entity": BRAND["entity"], "slogan": BRAND["slogan"],
            "website": BRAND["urls"]["website"], "help": BRAND["urls"]["help"],
            "android": BRAND["urls"]["android_store"], "ios": BRAND["urls"]["ios_store"],
            "desktop": BRAND["urls"]["desktop_download"],
        }.items()}), encoding="utf-8")
    (theme / "core" / "css" / "server.css").write_text(render(tpl / "server.css.tmpl"), encoding="utf-8")
    for name in ["logo.svg", "logo.png", "logo-icon.svg", "favicon.ico", "favicon.png", "favicon.svg", "favicon-touch.png"]:
        src = GEN / "server" / name
        # theme convention: core/img/logo.svg is the *coloured* logo
        if name == "logo.svg":
            src = GEN / "svg" / "kambou-logo.svg"
        copy(src, theme / "core" / "img" / name)

    # 2. Assets the theming app imports (stored in appdata -> survives updates)
    assets = out / "assets"
    for name in ["logo.svg", "logoheader.svg", "favicon.svg", "background.png"]:
        copy(GEN / "server" / name, assets / name)

    # 3. Starter files for new accounts (replaces Nextcloud's sample files)
    shutil.copytree(ROOT / "server" / "skeleton", out / "skeleton")
    copy(GEN / "server" / "background.png", out / "skeleton" / "Photos" / f"{BRAND['name']}.png")

    # 4. Docker entrypoint hook: re-applies theming on every container start,
    #    so an upgrade or a reset can never leave the instance un-branded.
    hook = out / "hooks" / "before-starting" / "50-kambou-branding.sh"
    hook.parent.mkdir(parents=True)
    hook.write_text(render(tpl / "kambou-branding.sh.tmpl"), encoding="utf-8")
    hook.chmod(0o755)
    log(f"server branding written to {out}")


# ---------------------------------------------------------------------------
# Android
# ---------------------------------------------------------------------------
def cmd_android(args) -> None:
    up = Path(args.upstream).resolve()
    a = BRAND["android"]
    gradle = up / "app" / "build.gradle.kts"
    if not gradle.exists():
        raise BrandingError(f"{gradle} not found - is {up} a nextcloud/android checkout?")
    g = gradle.read_text(encoding="utf-8")
    base = a["base_flavor"]
    if f'register("{base}")' not in g:
        raise BrandingError(f'base flavor "{base}" not found in app/build.gradle.kts')
    if not (up / "app" / "src" / base / "java").is_dir():
        raise BrandingError(f"app/src/{base}/java missing upstream")
    setup_main = (up / "app/src/main/res/values/setup.xml").read_text(encoding="utf-8")

    # All Kambou resources live OUTSIDE the upstream sources; the init script adds
    # them as an extra source set. Upstream files are never modified.
    out = (Path(args.out).resolve() if args.out else up / "kambou-branding")
    if out.exists():
        shutil.rmtree(out)
    res = out / "res"
    shutil.copytree(GEN / "android" / "res", res)

    # setup.xml: only the keys we override. Android merges flavor resources
    # key-by-key over main, so new upstream keys keep their defaults.
    c, u = BRAND["colors"], BRAND["urls"]
    p = a["authority_prefix"]
    overrides = {
        ("bool", "is_branded_client"): "true",
        ("string", "app_name"): BRAND["name"],
        ("string", "account_type"): a["account_type"],
        ("string", "authority"): f"{p}.provider",
        ("string", "users_and_groups_search_authority"): f"{p}.android.providers.UsersAndGroupsSearchProvider",
        ("string", "users_and_groups_share_with"): f"{p}.android.providers.UsersAndGroupsSearchProvider.action.SHARE_WITH",
        ("string", "document_provider_authority"): f"{p}.documents",
        ("string", "file_provider_authority"): f"{p}.files",
        ("string", "image_cache_provider_authority"): f"{p}.imageCache.provider",
        ("string", "db_file"): f"{BRAND['slug']}.db",
        ("string", "db_name"): BRAND["slug"],
        ("string", "data_folder"): BRAND["slug"],
        ("string", "default_display_name_for_root_folder"): BRAND["name"],
        ("string", "name_for_branded_user_agent"): BRAND["name"],
        ("string", "provider_registration_server"): u["register"],
        ("string", "suggested_server"): u["server"],
        ("string", "url_help"): u["help"],
        ("string", "privacy_url"): u["privacy"],
        ("bool", "imprint_enabled"): "true" if u["imprint"] else "false",
        ("string", "url_imprint"): u["imprint"],
        ("string", "sourcecode_url"): u["source_code"],
        ("string", "url_app_download"): u["android_store"],
        ("string", "url_server_install"): u["website"],
        ("string", "mail_logger"): BRAND["support_email"],
        ("string", "login_data_own_scheme"): a["login_scheme"],
        ("string", "push_server_url"): u["push_server"],
        ("bool", "participate_enabled"): "false",
        ("bool", "show_whats_new"): "false",
        ("bool", "recommend_enabled"): "true",
        ("color", "primary"): c["primary"],
        ("color", "primary_dark"): c["primary_dark"],
        ("color", "color_accent"): c["accent"],
        ("color", "login_text_color"): c["on_primary"],
        ("color", "login_text_hint_color"): "#C9EDB4",
    }
    lg = BRAND.get("login", {})
    if lg.get("lock_server"):
        # Login goes straight to Kambou's login page (Nextcloud login flow v2):
        # no server address to type, no other servers.
        login_v2 = u["server"].rstrip("/") + "/index.php/login/v2"
        overrides[("string", "webview_login_url")] = login_v2
        overrides[("bool", "show_server_url_input")] = "false"
        # "Sign up" also posts a login flow v2 request: send it to the server's
        # login page (which shows the Registration app's link when installed).
        overrides[("string", "provider_registration_server")] = login_v2
    if not lg.get("multiaccount", True):
        overrides[("bool", "disable_multiaccount")] = "true"
    lines = ['<?xml version="1.0" encoding="utf-8"?>',
             "<!-- Generated by tools/kambou.py from brand/brand.json. Do not edit. -->",
             "<resources>"]
    missing = []
    for (typ, name), value in overrides.items():
        if not re.search(rf'<{typ} name="{re.escape(name)}"', setup_main):
            missing.append(f"{typ}/{name}")
            continue
        extra = ' translatable="false"' if typ == "string" else ""
        lines.append(f'    <{typ} name="{name}"{extra}>{escape(value)}</{typ}>')
    lines.append("</resources>")
    if missing:
        # A key we override disappeared upstream: fail so nobody ships a half-branded app.
        raise BrandingError("setup.xml keys no longer exist upstream: " + ", ".join(missing))
    (res / "values").mkdir(parents=True, exist_ok=True)
    (res / "values" / "setup.xml").write_text("\n".join(lines) + "\n", encoding="utf-8")

    init = render(ROOT / "android" / "kambou.init.gradle.tmpl",
                  res_dir=res.as_posix(), base_flavor=base,
                  application_id=a["application_id"])
    (out / "kambou.init.gradle").write_text(init, encoding="utf-8")
    # Keep the upstream checkout's `git status` clean.
    exclude = up / ".git" / "info" / "exclude"
    if out.is_relative_to(up) and exclude.parent.is_dir():
        rel = "/" + out.relative_to(up).as_posix() + "/"
        lines_ex = exclude.read_text().splitlines() if exclude.exists() else []
        if rel not in lines_ex:
            exclude.write_text("\n".join(lines_ex + [rel]) + "\n")
    log(f"android overlay written to {out}")
    log(f"build with: (cd {up} && ./gradlew --init-script {out / 'kambou.init.gradle'} assembleKambouRelease)")


# ---------------------------------------------------------------------------
# iOS
# ---------------------------------------------------------------------------
def swift_str(s: str) -> str:
    return '"' + s.replace("\\", "\\\\").replace('"', '\\"') + '"'


def hex_to_uicolor(h: str) -> str:
    h = h.lstrip("#")
    r, g, b = (int(h[i:i + 2], 16) for i in (0, 2, 4))
    return f"UIColor(red: {r}.0 / 255.0, green: {g}.0 / 255.0, blue: {b}.0 / 255.0, alpha: 1.0)"


def cmd_ios(args) -> None:
    up = Path(args.upstream).resolve()
    brand_dir = up / "Brand"
    ncbrand = brand_dir / "NCBrand.swift"
    pbx = up / "Nextcloud.xcodeproj" / "project.pbxproj"
    for f in (ncbrand, pbx):
        if not f.exists():
            raise BrandingError(f"{f} not found - is {up} a nextcloud/ios checkout?")
    i, u, c = BRAND["ios"], BRAND["urls"], BRAND["colors"]
    bundle = f'{i["bundle_id_prefix"]}.client'

    # Idempotency: always patch from pristine upstream files.
    if (up / ".git").exists():
        subprocess.run(["git", "-C", str(up), "checkout", "--", "Brand", "Nextcloud.xcodeproj/project.pbxproj"],
                       check=True)

    # 1. NCBrand.swift - patch values only, keep upstream logic intact.
    s = ncbrand.read_text(encoding="utf-8")
    values = {
        "brand": BRAND["name"],
        "brandUserAgent": BRAND["name"],
        "textCopyrightNextcloudiOS": f"{BRAND['name']} for iOS %@",
        "textCopyrightNextcloudServer": f"{BRAND['name']} Server %@",
        "pushNotificationServerProxy": u["push_server"],
        "linkLoginHost": u["website"],
        "linkloginPreferredProviders": u["register"],
        "webLoginAutenticationProtocol": f'{i["login_scheme"]}://',
        "privacy": u["privacy"],
        "sourceCode": u["source_code"],
        "appStoreUrl": u["ios_store"],
        "capabilitiesGroup": i["app_group"],
        "capabilitiesGroupApps": i["apps_group"],
    }
    for key, val in values.items():
        s = sub_once(s, rf'(\b(?:var|let) {key}: String = )"(?:[^"\\]|\\.)*"',
                     lambda m, v=val: m.group(1) + swift_str(v), f"NCBrandOptions.{key}")
    s = sub_once(s, r'(\bvar disable_show_more_nextcloud_apps_in_settings: Bool = )\w+', r"\1true",
                 "disable_show_more_nextcloud_apps_in_settings")
    # No crash reporting to Nextcloud's Firebase project (privacy; see step 3b).
    s = sub_once(s, r'(\bvar disable_crash_service: Bool = )\w+', r"\1true", "disable_crash_service")
    # Login locked to Kambou's server: address pre-filled and not editable.
    lg = BRAND.get("login", {})
    if lg.get("lock_server"):
        s = sub_once(s, r'(\bvar loginBaseUrl: String = )"[^"]*"', lambda m: m.group(1) + swift_str(u["server"]),
                     "NCBrandOptions.loginBaseUrl")
        s = sub_once(s, r'(\bvar disable_request_login_url: Bool = )\w+', r"\1true", "disable_request_login_url")
    if not lg.get("multiaccount", True):
        s = sub_once(s, r'(\bvar disable_multiaccount: Bool = )\w+', r"\1true", "disable_multiaccount")
    # Kambou-only switch: no end-to-end encrypted folders (see step 1b).
    s = sub_once(s, r'(\n(\s*)var disable_crash_service: Bool = \w+\n)',
                 lambda m: m.group(1) + f'{m.group(2)}var disable_e2ee: Bool = {"true" if i.get("disable_e2ee") else "false"} // {BRAND["name"]}\n',
                 "disable_e2ee option")
    s = sub_once(s, r'(\blet customer: UIColor = )UIColor\([^)]*\)[^\n]*',
                 lambda m: m.group(1) + hex_to_uicolor(c["primary"]) + f" // {BRAND['name']}: {c['primary']}",
                 "NCBrandColor.customer")
    ncbrand.write_text(s, encoding="utf-8")

    # 1b. End-to-end encryption off when ios.disable_e2ee: the app then never
    # holds E2EE keys and doesn't offer the setup (export-compliance reasons).
    # Anchored edits, guarded by NCBrandOptions.shared.disable_e2ee.
    guard = "!NCBrandOptions.shared.disable_e2ee"
    e2ee_edits = [
        ("iOSClient/Settings/NCPreferences.swift",
         r"(func isEndToEndEnabled\(account: String\) -> Bool \{\n)",
         lambda m: m.group(1) + "        if NCBrandOptions.shared.disable_e2ee { return false }\n"),
        ("iOSClient/Settings/Settings/NCSettingsView.swift",
         r"if capabilities\.e2EEEnabled \{", lambda m: f"if capabilities.e2EEEnabled, {guard} {{"),
        ("iOSClient/Settings/E2EE/NCManageE2EEModel.swift",
         r"if capabilities\.e2EEEnabled \{", lambda m: f"if capabilities.e2EEEnabled, {guard} {{"),
        ("iOSClient/Main/Collection Common/NCCollectionViewCommon+CollectionViewDelegate.swift",
         r"if capabilities\.e2EEEnabled \{", lambda m: f"if capabilities.e2EEEnabled, {guard} {{"),
    ]
    for rel, rx, repl in e2ee_edits:
        f = up / rel
        if (up / ".git").exists():
            subprocess.run(["git", "-C", str(up), "checkout", "--", rel], check=True)
        if i.get("disable_e2ee"):
            f.write_text(sub_once(f.read_text(encoding="utf-8"), rx, repl, f"E2EE guard in {rel}"), encoding="utf-8")

    # 2. Display names, app group and keychain group in plists/entitlements.
    upstream_group = "group.it.twsweb.Crypto-Cloud"
    upstream_keychain = "$(AppIdentifierPrefix)it.twsweb.Crypto-Cloud"
    keychain = "$(AppIdentifierPrefix)" + i["app_group"].removeprefix("group.")
    for f in sorted(brand_dir.glob("*.plist")):
        t = f.read_text(encoding="utf-8")
        t = re.sub(r"(<key>CFBundleDisplayName</key>\s*<string>)Nextcloud", rf"\g<1>{BRAND['name']}", t)
        t = t.replace(upstream_group, i["app_group"])
        t = t.replace("<string>it.twsweb.Nextcloud</string>", f"<string>{bundle}</string>")
        t = t.replace("https://cloud.nextcloud.com", u["server"])
        # Nextcloud's export compliance code belongs to Nextcloud's App Store
        # account. Use Kambou's own (ios.export_compliance_code) or drop it, in
        # which case App Store Connect asks the compliance questions per build.
        code = i.get("export_compliance_code", "")
        rx = r"\s*<key>ITSEncryptionExportComplianceCode</key>\s*<string>[^<]*</string>"
        t = re.sub(rx, (f"\n\t<key>ITSEncryptionExportComplianceCode</key>\n\t<string>{code}</string>" if code else ""), t)
        # Encryption declaration (a legal choice for the publisher): null keeps upstream's value.
        nonexempt = i.get("uses_non_exempt_encryption")
        if nonexempt is not None:
            t = re.sub(r"(<key>ITSAppUsesNonExemptEncryption</key>\s*)<(?:true|false)/>",
                       rf"\g<1><{'true' if nonexempt else 'false'}/>", t)
        f.write_text(t, encoding="utf-8")
    for f in sorted(brand_dir.glob("*.entitlements")):
        t = f.read_text(encoding="utf-8")
        t = t.replace(upstream_keychain, keychain)
        t = t.replace(upstream_group, i["app_group"]).replace("group.com.nextcloud.apps", i["apps_group"])
        if not u["push_server"]:
            # No push proxy for Kambou: drop the push entitlement so the App Store
            # profile doesn't need the Push Notifications capability.
            t = re.sub(r"\s*<key>aps-environment</key>\s*<string>[^<]*</string>", "", t)
        f.write_text(t, encoding="utf-8")

    # 3. Bundle identifiers / team in the Xcode project.
    p = pbx.read_text(encoding="utf-8")
    p = sub_once(p, r'PRODUCT_BUNDLE_IDENTIFIER = "it\.twsweb\.\$\(PRODUCT_NAME:rfc1034identifier\)"',
                 f'PRODUCT_BUNDLE_IDENTIFIER = "{bundle}"', "main app bundle id", count=0)
    p = sub_once(p, r'(PRODUCT_BUNDLE_IDENTIFIER = "?)it\.twsweb\.Nextcloud(?=[".;])',
                 rf"\g<1>{bundle}", "extension bundle ids", count=0)
    if i["development_team"]:
        p = re.sub(r"DEVELOPMENT_TEAM = \w+;", f'DEVELOPMENT_TEAM = {i["development_team"]};', p)
    # 3b. Firebase/Crashlytics stays off (disable_crash_service above), so skip
    # the dSYM upload phase and give the build the placeholder config file it
    # bundles (upstream keeps the real one out of git and uses Firebase's mock in CI).
    p = sub_once(p, r'\\"\$\{BUILD_DIR%/Build/\*\}/SourcePackages/checkouts/firebase-ios-sdk/Crashlytics/run\\"',
                 lambda m: 'echo \\"Kambou: crash reporting disabled, skipping Crashlytics dSYM upload\\"',
                 "Crashlytics dSYM upload phase")
    pbx.write_text(p, encoding="utf-8")
    gsi = up / "GoogleService-Info.plist"
    if not gsi.exists():
        gsi.write_text(GOOGLE_SERVICE_PLACEHOLDER.replace("__BUNDLE__", bundle), encoding="utf-8")

    # 4. Images.
    xc = brand_dir / "Custom.xcassets"
    copy(GEN / "ios" / "Icon-App-1024x1024@1x.png", xc / "AppIcon.appiconset" / "Icon-App-1024x1024@1x.png")
    copy(GEN / "ios" / "logo.svg", xc / "logo.imageset" / "logo.svg")
    copy(GEN / "ios" / "intro1.svg", xc / "intro1.imageset" / "intro1.svg")
    for n in (2, 3, 4):
        copy(GEN / "ios" / f"intro{n}.png", xc / f"intro{n}.imageset" / f"intro{n}.png")

    # 5. Verify nothing upstream-branded slipped through in the files we own.
    leftovers = [f.name for f in brand_dir.glob("*.entitlements") if "twsweb" in f.read_text(encoding="utf-8")]
    if leftovers:
        raise BrandingError(f"upstream identifiers left in: {leftovers}")
    log(f"iOS branding applied to {up}")
    log("open Nextcloud.xcodeproj, select your team, then Product > Archive")


GOOGLE_SERVICE_PLACEHOLDER = """<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<!-- Placeholder written by tools/kambou.py: Firebase is never configured in Kambou builds. -->
<plist version="1.0">
<dict>
	<key>API_KEY</key><string>AIzaSyKambouPlaceholderNotUsed000000000</string>
	<key>GCM_SENDER_ID</key><string>000000000000</string>
	<key>PLIST_VERSION</key><string>1</string>
	<key>BUNDLE_ID</key><string>__BUNDLE__</string>
	<key>PROJECT_ID</key><string>kambou-placeholder</string>
	<key>GOOGLE_APP_ID</key><string>1:000000000000:ios:0000000000000000</string>
	<key>IS_ADS_ENABLED</key><false/>
	<key>IS_ANALYTICS_ENABLED</key><false/>
	<key>IS_APPINVITE_ENABLED</key><false/>
	<key>IS_GCM_ENABLED</key><false/>
	<key>IS_SIGNIN_ENABLED</key><false/>
</dict>
</plist>
"""


# ---------------------------------------------------------------------------
# Landing site
# ---------------------------------------------------------------------------
def cmd_landing(args) -> None:
    src, out = ROOT / "landing", Path(args.out).resolve()
    if out.exists():
        shutil.rmtree(out)
    shutil.copytree(src, out)
    a = out / "assets"
    for rel, name in [("svg/kambou-logo.svg", "logo.svg"), ("svg/kambou-logo-white.svg", "logo-white.svg"),
                      ("svg/kambou-mark.svg", "mark.svg"), ("svg/favicon.svg", "favicon.svg"),
                      ("web/favicon.ico", "favicon.ico"), ("web/apple-touch-icon.png", "apple-touch-icon.png"),
                      ("web/icon-512.png", "icon-512.png")]:
        copy(GEN / rel, a / name)
    log(f"landing site written to {out}")


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    sp = ap.add_subparsers(dest="cmd", required=True)
    s = sp.add_parser("server"); s.add_argument("--out", default=str(ROOT / "dist" / "server")); s.set_defaults(fn=cmd_server)
    s = sp.add_parser("android"); s.add_argument("upstream"); s.add_argument("--out"); s.set_defaults(fn=cmd_android)
    s = sp.add_parser("ios"); s.add_argument("upstream"); s.set_defaults(fn=cmd_ios)
    s = sp.add_parser("landing"); s.add_argument("--out", default=str(ROOT / "dist" / "landing")); s.set_defaults(fn=cmd_landing)
    args = ap.parse_args()
    try:
        args.fn(args)
    except BrandingError as e:
        print(f"[kambou] ERROR: {e}", file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())
