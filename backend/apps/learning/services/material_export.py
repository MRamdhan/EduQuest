"""Ekspor daftar materi ke format CSV agar dapat diunduh dan diunggah ulang."""

from __future__ import annotations

import csv
import io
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


def export_materials_csv(materials: Iterable[Material]) -> tuple[str, int]:
    """Serialisasi iterable Material menjadi string CSV beserta jumlah baris."""
    buffer = io.StringIO()
    writer = csv.DictWriter(
        buffer,
        fieldnames=MATERIAL_CSV_COLUMNS,
        lineterminator="\n",
    )
    writer.writeheader()
    count = 0
    for material in materials:
        writer.writerow(
            {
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
        )
        count += 1
    return buffer.getvalue(), count
