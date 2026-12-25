# SPDX-License-Identifier: AGPL-3.0-or-later
"""List the canonical native UI sources and hash every file of the web shell."""
import argparse
import hashlib
from pathlib import Path

shell = Path(__file__).resolve().parents[1] / "ardoisix-shell"
# These adapters mount the shared views in the browser document.
web_only = {"ardoisix-shared-shell.mjs", "ardoisix-shared-right-panel.mjs",
            "ardoisix-shared-right-panel.css", "ardoisix-panel-scope.mjs"}
# Files a shared module loads at run time, beside it: the ManyUI panels (WEB-013) load the
# panel builder and the vendored manyui-web package.
runtime = ("panel-view.wasm", "vendor/manyui-web/")
common_sum = "SHARED-UI-SHA256SUMS"
shell_sum = "SHELL-SHA256SUMS"
files = sorted(p for p in shell.rglob("*")
               if p.is_file() and p.relative_to(shell).as_posix() not in {common_sum, shell_sum})
# A module generated from its TypeScript source (scripts/build-shell.ts) is shared as that
# source, which each host builds.
SOURCES = {".mjs": ".mts", ".js": ".ts"}
generated = {p for p in files if p.suffix in SOURCES and p.with_suffix(SOURCES[p.suffix]).exists()}
common = [p for p in files if p.parent == shell and p.name.startswith("ardoisix-")
          and p.name not in web_only and p not in generated
          and p.suffix in {".js", ".mjs", ".ts", ".mts", ".css", ".svg"} and not p.name.endswith(".d.ts")]
common += [p for p in files if p.relative_to(shell).as_posix().startswith(runtime)]

parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument("--check", action="store_true")
args = parser.parse_args()
for name, entries in [(common_sum, common), (shell_sum, files)]:
    result = "".join(f"{hashlib.sha256(p.read_bytes()).hexdigest()}  {p.relative_to(shell).as_posix()}\n"
                     for p in entries)
    if args.check:
        if (shell / name).read_bytes() != result.encode():
            raise SystemExit(f"Outdated manifest: {name}")
    else:
        (shell / name).write_bytes(result.encode())
