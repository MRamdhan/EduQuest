"""Validasi cepat file JSON materi EduQuest di data/materials_json/.

Contoh:
    python scripts/validate_materials.py
"""

import json
import sys
from pathlib import Path

MATERIALS_DIR = Path("data/materials_json")
REQUIRED_MATERIAL = {
    "title", "slug", "kelas", "topic", "topic_code", "summary", "content", "order",
}
REQUIRED_QUESTION = {
    "source_id", "difficulty", "question_text", "options", "correct_option", "hint", "explanation",
}


def check(path: Path) -> list[str]:
    errors = []
    try:
        data = json.loads(path.read_text(encoding="utf-8"))
    except Exception as exc:  # noqa: BLE001
        return [f"{path.name}: JSON tidak valid: {exc}"]

    for key in ("level_code", "subject_name", "material", "questions"):
        if key not in data:
            errors.append(f"{path.name}: tidak ada '{key}'")
    material = data.get("material", {})
    for key in REQUIRED_MATERIAL:
        if not material.get(key):
            errors.append(f"{path.name}: material.{key} kosong")
    questions = data.get("questions", [])
    if not 5 <= len(questions) <= 10:
        errors.append(f"{path.name}: jumlah soal {len(questions)}, seharusnya 5-10")
    for i, q in enumerate(questions, start=1):
        for key in REQUIRED_QUESTION:
            if not q.get(key):
                errors.append(f"{path.name}: soal {i} field '{key}' kosong")
        options = q.get("options", [])
        keys = {o.get("key") for o in options}
        if len(options) != 4 or keys != {"A", "B", "C", "D"}:
            errors.append(f"{path.name}: soal {i} opsi bukan A-D lengkap")
        if q.get("correct_option") not in keys:
            errors.append(f"{path.name}: soal {i} correct_option tidak ada di opsi")
        if q.get("difficulty") not in (1, 2, 3):
            errors.append(f"{path.name}: soal {i} difficulty bukan 1-3")
    # tanda $ harus berpasangan agar KaTeX tidak rusak
    for label, text in [("content", material.get("content", ""))] + [
        (f"soal {i}", json.dumps(q, ensure_ascii=False)) for i, q in enumerate(questions, start=1)
    ]:
        if text.count("$") % 2:
            errors.append(f"{path.name}: {label} tanda $ tidak berpasangan")
    return errors


def main() -> int:
    files = sorted(MATERIALS_DIR.glob("*.json"))
    if not files:
        print("Tidak ada file JSON.")
        return 1
    all_errors = []
    slugs = {}
    for path in files:
        all_errors.extend(check(path))
        data = json.loads(path.read_text(encoding="utf-8"))
        slug = data.get("material", {}).get("slug")
        if slug in slugs:
            all_errors.append(f"{path.name}: slug duplikat dengan {slugs[slug]}")
        slugs[slug] = path.name
    if all_errors:
        print("\n".join(all_errors))
        print(f"\n{len(all_errors)} masalah pada {len(files)} file.")
        return 1
    print(f"OK: {len(files)} file valid.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
