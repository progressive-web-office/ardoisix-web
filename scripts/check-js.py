# SPDX-FileCopyrightText: 2026 Sébastien Celles
# SPDX-License-Identifier: AGPL-3.0-or-later
"""Refuse new hand-written JavaScript: new code is TypeScript or Rust.

scripts/js-allowlist.txt lists the JavaScript files that remain. A JavaScript file must be
on the list, or be generated from its TypeScript source beside it (x.mts gives x.mjs, x.ts
gives x.js). The list only shrinks: a listed file that is gone, or now generated, must
leave it.
"""
import os
import sys
from pathlib import Path

root = Path(__file__).resolve().parents[1]
allowlist = root / "scripts" / "js-allowlist.txt"
skip = {".git", "node_modules", "dist", "dist-portable", "test-results", "playwright-report", "target"}
third_party = ("ardoisix-shell/vendor/", "ardoisix-shell/inkcommons/")
SOURCES = {".mjs": ".mts", ".js": ".ts", ".cjs": ".cts"}


def javascript():
    for folder, dirs, files in os.walk(root):
        dirs[:] = [d for d in dirs if d not in skip]
        for name in files:
            path = Path(folder, name)
            if path.suffix in SOURCES:
                relative = path.relative_to(root).as_posix()
                if not relative.startswith(third_party):
                    yield relative


def generated(relative):
    path = root / relative
    return path.with_suffix(SOURCES[path.suffix]).exists()


listed = [line.strip() for line in allowlist.read_text().splitlines() if line.strip() and not line.startswith("#")]
errors = []
present = set(javascript())
for relative in sorted(present - set(listed)):
    if not generated(relative):
        errors.append(f"{relative}: new JavaScript; write it in TypeScript (.ts, .mts) or Rust")
for relative in listed:
    if relative not in present:
        errors.append(f"{relative}: gone; remove it from scripts/js-allowlist.txt")
    elif generated(relative):
        errors.append(f"{relative}: now generated from its TypeScript source; remove it from scripts/js-allowlist.txt")
if listed != sorted(set(listed)):
    errors.append("scripts/js-allowlist.txt: keep the list sorted, each file once")
for error in errors:
    print(error, file=sys.stderr)
sys.exit(1 if errors else 0)
