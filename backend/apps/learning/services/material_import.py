"""Template dan impor massal materi pembelajaran dari file CSV.

Semua baris divalidasi lebih dulu; jika ada satu saja yang salah, tidak ada
materi yang disimpan sehingga admin dapat memperbaiki file lalu mengunggah ulang.
"""

from __future__ import annotations

import csv
import io
from dataclasses import dataclass, field

from django.core.exceptions import ValidationError
from django.db import transaction
from django.utils.text import slugify

from apps.learning.constants import is_valid_kelas
from apps.learning.models import EducationLevel, Material, Subject
from apps.learning.services.material_export import MATERIAL_CSV_COLUMNS

MAX_ROWS = 500
MAX_BYTES = 2_000_000
REQUIRED_COLUMNS = ("title", "jenjang", "subject", "content")

STATUS_ALIASES = {
    "published": Material.Status.PUBLISHED,
    "terbit": Material.Status.PUBLISHED,
    "draft": Material.Status.DRAFT,
    "draf": Material.Status.DRAFT,
    "archived": Material.Status.ARCHIVED,
    "arsip": Material.Status.ARCHIVED,
    "diarsipkan": Material.Status.ARCHIVED,
}

SAMPLE_MATERIAL_ROW = {
    "title": "Pengenalan Ekosistem",
    "jenjang": "SMP",
    "subject": "Ilmu Pengetahuan Alam",
    "kelas": "7",
    "topic": "Ekosistem dan Interaksi Makhluk Hidup",
    "topic_code": "SMP-IPA-01",
    "status": "published",
    "summary": "Ringkasan singkat komponen biotik dan abiotik dalam ekosistem.",
    "content": "# Pengenalan Ekosistem\n\nEkosistem terdiri atas komponen biotik dan abiotik.",
}


def material_csv_template() -> str:
    """Hasilkan CSV template materi beserta satu baris contoh valid."""
    buffer = io.StringIO()
    writer = csv.DictWriter(
        buffer,
        fieldnames=MATERIAL_CSV_COLUMNS,
        lineterminator="\n",
    )
    writer.writeheader()
    writer.writerow(SAMPLE_MATERIAL_ROW)
    return buffer.getvalue()


@dataclass
class MaterialImportResult:
    created: int = 0
    errors: list[str] = field(default_factory=list)

    @property
    def ok(self) -> bool:
        return not self.errors


def _unique_material_slug(
    level_code: str,
    subject_name: str,
    title: str,
    used_slugs: set[str],
) -> str:
    base = slugify(f"{level_code}-{subject_name}-{title}")[:200] or "materi"
    candidate = base
    suffix = 2
    while candidate in used_slugs:
        tail = f"-{suffix}"
        candidate = f"{base[: 220 - len(tail)]}{tail}"
        suffix += 1
    used_slugs.add(candidate)
    return candidate


def _parse_material_row(
    row: dict[str, str],
    line_number: int,
    levels_by_code: dict[str, EducationLevel],
    subjects_by_key: dict[tuple[int, str], Subject],
    used_slugs: set[str],
) -> tuple[Material | None, list[str]]:
    errors: list[str] = []

    title = (row.get("title") or "").strip()
    jenjang_raw = (row.get("jenjang") or "").strip()
    subject_raw = (row.get("subject") or row.get("mapel") or "").strip()
    kelas_raw = (row.get("kelas") or "").strip()
    topic = (row.get("topic") or "").strip()
    topic_code = (row.get("topic_code") or "").strip()
    status_raw = (row.get("status") or "").strip().lower()
    summary = (row.get("summary") or "").strip()
    content = (row.get("content") or "").strip()

    if not title:
        errors.append(f"Baris {line_number}: title tidak boleh kosong.")
    elif len(title) > 200:
        errors.append(f"Baris {line_number}: title maksimal 200 karakter.")

    if not content:
        errors.append(f"Baris {line_number}: content tidak boleh kosong.")

    level = levels_by_code.get(jenjang_raw.lower()) if jenjang_raw else None
    if not jenjang_raw:
        errors.append(f"Baris {line_number}: jenjang tidak boleh kosong.")
    elif level is None:
        errors.append(f"Baris {line_number}: jenjang '{jenjang_raw}' tidak ditemukan.")

    subject = None
    if not subject_raw:
        errors.append(f"Baris {line_number}: subject tidak boleh kosong.")
    elif level is not None:
        subject = subjects_by_key.get((level.pk, subject_raw.lower()))
        if subject is None:
            errors.append(
                f"Baris {line_number}: mata pelajaran '{subject_raw}' untuk jenjang '{level.code}' tidak ditemukan."
            )

    kelas = None
    if kelas_raw:
        if not kelas_raw.lstrip("-").isdigit():
            errors.append(f"Baris {line_number}: kelas harus berupa angka (isi: '{kelas_raw}').")
        else:
            kelas = int(kelas_raw)
            if level is not None and not is_valid_kelas(level.code, kelas):
                errors.append(
                    f"Baris {line_number}: kelas {kelas} tidak sesuai untuk jenjang {level.code}."
                )

    status_value = Material.Status.PUBLISHED
    if status_raw:
        status_value = STATUS_ALIASES.get(status_raw, "")
        if not status_value:
            errors.append(
                f"Baris {line_number}: status '{status_raw}' tidak valid (gunakan published, draft, atau archived)."
            )

    if len(topic) > 160:
        errors.append(f"Baris {line_number}: topic maksimal 160 karakter.")
    if len(topic_code) > 40:
        errors.append(f"Baris {line_number}: topic_code maksimal 40 karakter.")

    if errors or subject is None or level is None:
        return None, errors

    material = Material(
        subject=subject,
        title=title,
        slug=_unique_material_slug(level.code, subject.name, title, used_slugs),
        kelas=kelas,
        topic=topic,
        topic_code=topic_code,
        summary=summary,
        content=content,
        status=status_value,
    )
    try:
        material.full_clean()
    except ValidationError as exc:
        for field_errors in exc.message_dict.values():
            for message in field_errors:
                errors.append(f"Baris {line_number}: {message}")
        return None, errors

    return material, []


def import_materials_csv(raw_bytes: bytes) -> MaterialImportResult:
    """Validasi dan simpan seluruh materi dari payload byte CSV."""
    if len(raw_bytes) > MAX_BYTES:
        return MaterialImportResult(
            errors=[f"Ukuran file melebihi batas {MAX_BYTES // 1_000_000} MB."]
        )

    try:
        text = raw_bytes.decode("utf-8-sig")
    except UnicodeDecodeError:
        return MaterialImportResult(
            errors=["File harus berenkode UTF-8 (simpan ulang sebagai CSV UTF-8)."]
        )

    if not text.strip():
        return MaterialImportResult(errors=["File CSV kosong."])

    reader = csv.DictReader(io.StringIO(text))
    if not reader.fieldnames:
        return MaterialImportResult(errors=["Header CSV tidak ditemukan."])

    headers = {h.strip() for h in reader.fieldnames if h}
    missing = [col for col in REQUIRED_COLUMNS if col not in headers]
    if missing:
        return MaterialImportResult(
            errors=[f"Kolom wajib tidak ada: {', '.join(missing)}."]
        )

    raw_rows = [
        (idx, {k.strip(): (v or "") for k, v in row.items() if k is not None})
        for idx, row in enumerate(reader, start=2)
        if any((v or "").strip() for v in row.values())
    ]
    if not raw_rows:
        return MaterialImportResult(errors=["File tidak berisi baris materi."])
    if len(raw_rows) > MAX_ROWS:
        return MaterialImportResult(
            errors=[f"Maksimal {MAX_ROWS} materi per file (ditemukan {len(raw_rows)} baris)."]
        )

    levels_by_code = {lvl.code.lower(): lvl for lvl in EducationLevel.objects.all()}
    subjects_by_key = {
        (subj.level_id, subj.name.lower()): subj
        for subj in Subject.objects.select_related("level").all()
    }
    used_slugs = set(Material.objects.values_list("slug", flat=True))

    to_create: list[Material] = []
    errors: list[str] = []
    for line_number, row in raw_rows:
        material, row_errors = _parse_material_row(
            row,
            line_number,
            levels_by_code,
            subjects_by_key,
            used_slugs,
        )
        if row_errors:
            errors.extend(row_errors)
        elif material is not None:
            to_create.append(material)

    if errors:
        return MaterialImportResult(errors=errors)

    with transaction.atomic():
        for material in to_create:
            material.save()

    return MaterialImportResult(created=len(to_create))
