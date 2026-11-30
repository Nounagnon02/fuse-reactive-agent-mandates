"""Package the local delivery without secrets, model cache or installed dependencies."""
from pathlib import Path
import hashlib
import json
import os
import zipfile

project = Path(__file__).resolve().parents[1]
root = project.parent
excluded_dirs = {"node_modules", "data", "artifacts", ".git", "__pycache__"}
files = []
for directory, dirs, names in os.walk(root):
    dirs[:] = sorted(d for d in dirs if d not in excluded_dirs and not (Path(directory) / d).is_symlink())
    for name in sorted(names):
        path = Path(directory) / name
        if path.is_symlink() or path.suffix in {".zip", ".log", ".pyc"}:
            continue
        if name.startswith(".env") and name != ".env.example":
            continue
        if name in {"FUSE_source_manifest.json", "MANIFEST.sha256"}:
            continue
        files.append(path)
manifest = {
    str(p.relative_to(root)): hashlib.sha256(p.read_bytes()).hexdigest()
    for p in files
}
manifest_path = root / "FUSE_source_manifest.json"  # outside the git repository
manifest_path.write_text(json.dumps({"algorithm": "SHA-256", "files": manifest}, indent=2) + "\n")
files.append(manifest_path)
archive = root / "FUSE_livraison.zip"
with zipfile.ZipFile(archive, "w", zipfile.ZIP_DEFLATED) as z:
    for path in files:
        z.write(path, "FUSE/" + str(path.relative_to(root)))
with zipfile.ZipFile(archive) as z:
    assert z.testzip() is None
    names = z.namelist()
    assert not any("/.env" in n and not n.endswith("/.env.example") for n in names)
    assert not any(any("/" + d + "/" in n for d in excluded_dirs) for n in names)
    for name, expected in manifest.items():
        assert hashlib.sha256(z.read("FUSE/" + name)).hexdigest() == expected
print(json.dumps({"archive": str(archive), "files": len(files), "bytes": archive.stat().st_size,
                  "sha256": hashlib.sha256(archive.read_bytes()).hexdigest()}))
