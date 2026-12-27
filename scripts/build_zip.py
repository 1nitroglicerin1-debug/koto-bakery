"""Build the platform ZIP from runtime files and verify its directory and CRCs."""
import json
from pathlib import Path
from zipfile import ZIP_DEFLATED, ZIP_STORED, ZipFile

ROOT = Path(__file__).resolve().parents[1]
OUTPUT = ROOT / "koto-bakery_yandex.zip"


def build():
    manifest = ROOT / "assets" / "manifest.json"
    records = json.loads(manifest.read_text(encoding="utf-8"))
    assets = {p.relative_to(ROOT).as_posix(): p for p in (ROOT / "assets").rglob("*.webp")}
    if not assets or records.keys() != assets.keys():
        raise ValueError(f"WebP manifest mismatch: {records.keys() ^ assets.keys()}")
    for name, path in assets.items():
        if path.stat().st_size != records[name]["bytes"]:
            raise ValueError(f"Unexpected size for {name}")

    files = [ROOT / "index.html", *sorted(ROOT.glob("css/*.css")),
             *sorted(ROOT.glob("js/*.js")), ROOT / "fonts/Nunito-Black.woff2",
             ROOT / "fonts/OFL.txt", manifest, *sorted(assets.values())]
    with ZipFile(OUTPUT, "w", compression=ZIP_DEFLATED, compresslevel=9) as archive:
        for path in files:
            archive.write(path, path.relative_to(ROOT).as_posix(),
                          compress_type=ZIP_STORED if path.suffix == ".webp" else ZIP_DEFLATED)

    with ZipFile(OUTPUT) as archive:
        names = archive.namelist()
        if "index.html" not in names or any("\\" in name for name in names):
            raise ValueError("Invalid archive paths")
        corrupt = archive.testzip()
        if corrupt is not None:
            raise ValueError(f"Bad CRC: {corrupt}")
        print(f"{OUTPUT.name}: {OUTPUT.stat().st_size} bytes, {len(names)} files, "
              f"{len(assets)} WebP, root index.html, 0 backslashes, testzip()={corrupt}")


if __name__ == "__main__":
    build()
