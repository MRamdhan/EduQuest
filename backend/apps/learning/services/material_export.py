"""Ekspor daftar materi ke format CSV agar dapat diunduh dan diunggah ulang."""

from __future__ import annotations

import csv
import io
import unicodedata
from collections.abc import Iterable

from apps.learning.models import Material

MATERIAL_CSV_COLUMNS = [
    "title",
    "jenjang",
    "subject",
    "kelas",
    "topic",
    "topic_code",
    "status",
    "summary",
    "content",
]


# Prefix spreadsheet-sensitive cells with an apostrophe and an invisible
# delimiter. Escape the marker itself so importing our own CSV is reversible.
TEXT_PREFIX = "'\u200b"


def spreadsheet_text(value: str) -> str:
    for char in value:
        if char.isspace() or unicodedata.category(char) in {"Cf", "Cc"}:
            continue
        if char in "=+-@＝＋－＠" or value.startswith(TEXT_PREFIX):
            return TEXT_PREFIX + value
        break
    return value


def imported_text(value: str) -> str:
    return value.removeprefix(TEXT_PREFIX)


def export_materials_csv(materials: Iterable[Material]) -> tuple[str, int]:
    """Serialisasi iterable Material menjadi string CSV beserta jumlah baris."""
    buffer = io.StringIO()
    writer = csv.DictWriter(
        buffer,
        fieldnames=MATERIAL_CSV_COLUMNS,
        lineterminator="\r\n",
        quoting=csv.QUOTE_ALL,
    )
    writer.writeheader()
    count = 0
    for material in materials:
        row = {
            "title": material.title or "",
            "jenjang": material.subject.level.code if material.subject_id else "",
            "subject": material.subject.name if material.subject_id else "",
            "kelas": "" if material.kelas is None else str(material.kelas),
            "topic": material.topic or "",
            "topic_code": material.topic_code or "",
            "status": material.status or "",
            "summary": material.summary or "",
            "content": material.content or "",
        }
        writer.writerow({column: spreadsheet_text(value) for column, value in row.items()})
        count += 1
    return buffer.getvalue(), count
