"""Fetch the three data files into ~/.cache/scrawl/raw/. Safe to run twice.

Data: Willett et al. 2021, CC0 (https://zenodo.org/records/4695519), from the
Kaggle mirror saurabhshahane/handwriting-bci, which needs no login.
"""
import hashlib
import json
import shutil
import urllib.parse
import urllib.request
import zipfile
from pathlib import Path

RAW = Path.home() / ".cache" / "scrawl" / "raw"
BASE = "https://www.kaggle.com/api/v1/datasets/download/saurabhshahane/handwriting-bci/"
FILES = {
    "singleLetters.mat": "handwritingBCIData/Datasets/t5.2019.05.08/singleLetters.mat",
    "computerMouseTemplates.mat": "handwritingBCIData/Datasets/computerMouseTemplates.mat",
    "t5.2019.05.08_warpedCubes.mat":
        "handwritingBCIData/RNNTrainingSteps/Step1_TimeWarping/t5.2019.05.08_warpedCubes.mat",
}


def sha256(path):
    h = hashlib.sha256()
    with open(path, "rb") as f:
        for chunk in iter(lambda: f.read(1 << 20), b""):
            h.update(chunk)
    return h.hexdigest()


def fetch(name, remote):
    dest = RAW / name
    if dest.exists():
        return
    part = RAW / (name + ".part")
    url = BASE + urllib.parse.quote(remote, safe="")
    with urllib.request.urlopen(url, timeout=600) as r, open(part, "wb") as f:
        shutil.copyfileobj(r, f)
    if zipfile.is_zipfile(part) and part.read_bytes()[:2] == b"PK":
        # large files arrive zipped; take only the expected member, by name
        with zipfile.ZipFile(part) as z:
            member = next(m for m in z.namelist() if Path(m).name == name)
            with z.open(member) as src, open(dest, "wb") as out:
                shutil.copyfileobj(src, out)
        part.unlink()
    else:
        part.rename(dest)
    with open(dest, "rb") as f:
        if not f.read(6) == b"MATLAB":
            dest.rename(part)
            raise RuntimeError(f"{name}: download is not a MATLAB file, left at {part}")


def main():
    RAW.mkdir(parents=True, exist_ok=True)
    manifest = {}
    for name, remote in FILES.items():
        fetch(name, remote)
        p = RAW / name
        manifest[name] = {"bytes": p.stat().st_size, "sha256": sha256(p)}
        print(f"{name}  {manifest[name]['bytes']} bytes  sha256 {manifest[name]['sha256']}")
    (RAW / "manifest.json").write_text(json.dumps(manifest, indent=2) + "\n")


if __name__ == "__main__":
    main()
