# SPDX-License-Identifier: AGPL-3.0-or-later
"""Print the fingerprint Ardoisix pins a PWO embed dist by: for its manifest, its module and
every file under assets/, sorted by path, the path, a NUL byte and the SHA-256 of the file."""
import hashlib
import json
import sys
from pathlib import Path

root = Path(sys.argv[1]).resolve()
manifest = json.loads((root / "embed-manifest.json").read_text())
paths = {root / "embed-manifest.json", root / manifest["module"]}
paths.update(path for path in (root / "assets").rglob("*") if path.is_file())
digest = hashlib.sha256()
for path in sorted(paths, key=lambda path: path.relative_to(root).as_posix()):
    digest.update(path.relative_to(root).as_posix().encode() + b"\0")
    digest.update(hashlib.sha256(path.read_bytes()).digest())
print(digest.hexdigest())
