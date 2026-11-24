"""Backfill relasi soal-materi dan kode topik materi lama.

Langkah ini membuat data lama tetap kompatibel setelah Question memiliki
foreign key langsung ke Material:

1. Materi tanpa ``topic_code`` diberi kode ``ADM-XXXXXXXX`` yang unik.
2. Soal tanpa ``material`` dicocokkan lewat (mapel, kode topik) terlebih
   dahulu, lalu (mapel, kelas, topik) sebagai cadangan.
3. Kode topik soal ikut diisi dari materi hasil pencocokan agar pemilihan
   kuis lama tetap berjalan.
"""

from __future__ import annotations

import uuid

from django.db import migrations


def _unique_code(used: set[str]) -> str:
    while True:
        code = f"ADM-{uuid.uuid4().hex[:8].upper()}"
        if code not in used:
            used.add(code)
            return code


def backfill(apps, schema_editor):
    Material = apps.get_model("learning", "Material")
    Question = apps.get_model("learning", "Question")

    used_codes = set(
        Material.objects.exclude(topic_code="")
        .values_list("topic_code", flat=True)
    )
    for material in Material.objects.filter(topic_code="").order_by("id"):
        material.topic_code = _unique_code(used_codes)
        material.save(update_fields=["topic_code"])

    materials = list(
        Material.objects.all()
        .only("id", "subject_id", "kelas", "topic", "topic_code")
        .order_by("id")
    )

    by_code: dict[tuple[int, str], object] = {}
    by_code_kelas: dict[tuple[int, str, int | None], object] = {}
    by_topic: dict[tuple[int, str], object] = {}
    by_topic_kelas: dict[tuple[int, str, int | None], object] = {}

    for material in materials:
        code = (material.topic_code or "").strip().lower()
        topic = (material.topic or "").strip().lower()
        if code:
            by_code.setdefault((material.subject_id, code), material)
            by_code_kelas.setdefault(
                (material.subject_id, code, material.kelas), material
            )
        if topic:
            by_topic.setdefault((material.subject_id, topic), material)
            by_topic_kelas.setdefault(
                (material.subject_id, topic, material.kelas), material
            )

    for question in (
        Question.objects.filter(material__isnull=True)
        .only("id", "subject_id", "kelas", "topic", "topic_code")
        .order_by("id")
    ):
        code = (question.topic_code or "").strip().lower()
        topic = (question.topic or "").strip().lower()

        material = None
        if code:
            material = by_code_kelas.get(
                (question.subject_id, code, question.kelas)
            ) or by_code.get((question.subject_id, code))
        if material is None and topic:
            material = by_topic_kelas.get(
                (question.subject_id, topic, question.kelas)
            ) or by_topic.get((question.subject_id, topic))

        if material is None:
            continue

        question.material = material
        update_fields = ["material"]
        if not question.topic_code and material.topic_code:
            question.topic_code = material.topic_code
            update_fields.append("topic_code")
        question.save(update_fields=update_fields)


class Migration(migrations.Migration):

    dependencies = [
        ("learning", "0006_question_material"),
    ]

    operations = [
        migrations.RunPython(backfill, migrations.RunPython.noop),
    ]
