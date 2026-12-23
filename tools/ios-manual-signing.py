#!/usr/bin/env python3
"""Switch the branded Xcode project's app/extension targets to manual signing
with the App Store profiles made by tools/ios-signing.mjs.

    python3 tools/ios-manual-signing.py <xcode-project-dir> <signing.json>

Only touches build configurations whose PRODUCT_BUNDLE_IDENTIFIER is in
signing.json; fails loudly if one of them is not found.
"""
import json
import re
import sys
from pathlib import Path

proj, signing_file = Path(sys.argv[1]), Path(sys.argv[2])
signing = json.loads(signing_file.read_text())
pbx = proj / "Nextcloud.xcodeproj" / "project.pbxproj"
text = pbx.read_text(encoding="utf-8")

DROP = re.compile(r'^\s*"?(CODE_SIGN_STYLE|CODE_SIGN_IDENTITY(\[sdk=[^\]]*\])?|PROVISIONING_PROFILE(_SPECIFIER)?)"? = [^\n]*;\n', re.M)
seen = set()


def patch(m: re.Match) -> str:
    block = m.group(0)
    bid = re.search(r'PRODUCT_BUNDLE_IDENTIFIER = "?([^";]+)"?;', block)
    if not bid or bid.group(1) not in signing:
        return block
    prof = signing[bid.group(1)]
    seen.add(bid.group(1))
    block = DROP.sub("", block)
    ins = (
        "\t\t\t\tCODE_SIGN_STYLE = Manual;\n"
        '\t\t\t\tCODE_SIGN_IDENTITY = "Apple Distribution";\n'
        '\t\t\t\t"CODE_SIGN_IDENTITY[sdk=iphoneos*]" = "Apple Distribution";\n'
        f'\t\t\t\tPROVISIONING_PROFILE_SPECIFIER = "{prof["name"]}";\n'
    )
    return block.replace("buildSettings = {\n", "buildSettings = {\n" + ins, 1)


text = re.sub(r"isa = XCBuildConfiguration;.*?name = [^;]+;", patch, text, flags=re.S)
missing = set(signing) - seen
if missing:
    sys.exit(f"error: no build configuration found for {sorted(missing)}")
pbx.write_text(text, encoding="utf-8")
print(f"[kambou] manual signing set for {len(seen)} targets")
