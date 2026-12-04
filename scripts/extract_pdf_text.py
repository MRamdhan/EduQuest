"""Ekstrak teks buku PDF ke data/materials_extracted/<nama>.txt dengan penanda halaman.

Contoh:
    python scripts/extract_pdf_text.py data/materials_raw/Biologi_BS_KLS_XII_Rev.pdf
    python scripts/extract_pdf_text.py data/materials_raw/*.pdf
"""

import sys
from pathlib import Path

import pymupdf

RAW_DIR = Path("data/materials_raw")
OUT_DIR = Path("data/materials_extracted")


def extract(pdf_path: Path) -> Path:
    doc = pymupdf.open(pdf_path)
    out_path = OUT_DIR / f"{pdf_path.stem}.txt"
    parts = []
    for i, page in enumerate(doc, start=1):
        parts.append(f"\n===== HALAMAN {i} =====\n{page.get_text()}")
    out_path.write_text("".join(parts), encoding="utf-8")
    doc.close()
    return out_path


def main(args: list[str]) -> int:
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    paths = [Path(a) for a in args] or sorted(RAW_DIR.glob("*.pdf"))
    for path in paths:
        out = extract(path)
        print(f"{path.name} -> {out} ({out.stat().st_size} bytes)")
    return 0


if __name__ == "__main__":
    raise SystemExit(main(sys.argv[1:]))
