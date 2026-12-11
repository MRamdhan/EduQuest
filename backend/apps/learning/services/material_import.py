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
from apps.learning.services.material_export import MATERIAL_CSV_COLUMNS, imported_text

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
    updated: int = 0
    subjects_created: int = 0
    errors: list[str] = field(default_factory=list)

    @property
    def ok(self) -> bool:
        return not self.errors


MaterialKey = tuple[int, str, int | None]


def _material_identity_key(
    subject_id: int,
    title: str,
    kelas: int | None,
) -> MaterialKey:
    """Kunci identitas alami materi untuk proses merge/replace saat impor CSV."""
    return (subject_id, title.strip().lower(), kelas)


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


def _unique_subject_slug(
    level_id: int,
    subject_name: str,
    used_subject_slugs: set[tuple[int, str]],
) -> str:
    base = slugify(subject_name)[:90] or "mapel"
    candidate = base
    suffix = 2
    while (level_id, candidate) in used_subject_slugs:
        tail = f"-{suffix}"
        candidate = f"{base[: 100 - len(tail)]}{tail}"
        suffix += 1
    used_subject_slugs.add((level_id, candidate))
    return candidate


def _get_or_create_subject(
    level: EducationLevel,
    subject_name: str,
    subjects_by_key: dict[tuple[int, str], Subject],
    used_subject_slugs: set[tuple[int, str]],
) -> tuple[Subject, bool]:
    key = (level.pk, subject_name.lower())
    existing = subjects_by_key.get(key)
    if existing is not None:
        return existing, False

    subject = Subject.objects.create(
        level=level,
        name=subject_name,
        slug=_unique_subject_slug(level.pk, subject_name, used_subject_slugs),
    )
    subjects_by_key[key] = subject
    return subject, True


def _parse_material_row(
    row: dict[str, str],
    line_number: int,
    levels_by_code: dict[str, EducationLevel],
    subjects_by_key: dict[tuple[int, str], Subject],
    used_subject_slugs: set[tuple[int, str]],
    used_slugs: set[str],
    existing_by_key: dict[MaterialKey, Material],
    pending_new_by_key: dict[MaterialKey, Material],
) -> tuple[Material | None, bool, bool, MaterialKey | None, list[str]]:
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
    subject_created = False
    if not subject_raw:
        errors.append(f"Baris {line_number}: subject tidak boleh kosong.")
    elif len(subject_raw) > 80:
        errors.append(f"Baris {line_number}: subject maksimal 80 karakter.")
    elif level is not None:
        subject, subject_created = _get_or_create_subject(
            level,
            subject_raw,
            subjects_by_key,
            used_subject_slugs,
        )

    kelas = None
    if kelas_raw:
        if not (kelas_raw.isascii() and kelas_raw.isdecimal() and len(kelas_raw) <= 2):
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
        return None, False, subject_created, None, errors

    key = _material_identity_key(subject.pk, title, kelas)
    existing = existing_by_key.get(key)
    is_update = existing is not None

    if existing is not None:
        material = existing
    elif key in pending_new_by_key:
        material = pending_new_by_key[key]
    else:
        material = Material(
            subject=subject,
            slug=_unique_material_slug(level.code, subject.name, title, used_slugs),
        )

    material.title = title
    material.kelas = kelas
    material.topic = topic
    material.topic_code = topic_code
    material.summary = summary
    material.content = content
    material.status = status_value

    try:
        material.full_clean()
    except ValidationError as exc:
        for field_errors in exc.message_dict.values():
            for message in field_errors:
                errors.append(f"Baris {line_number}: {message}")
        return None, is_update, subject_created, key, errors

    return material, is_update, subject_created, key, []


def import_materials_csv(raw_bytes: bytes) -> MaterialImportResult:
    """Validasi dan simpan seluruh materi dari payload byte CSV (merge/replace jika sama)."""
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
        (idx, {k.strip(): imported_text(v or "") for k, v in row.items() if k is not None})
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
    all_subjects = list(Subject.objects.select_related("level").all())
    subjects_by_key = {
        (subj.level_id, subj.name.lower()): subj
        for subj in all_subjects
    }
    used_subject_slugs = {(subj.level_id, subj.slug) for subj in all_subjects}
    used_slugs = set(Material.objects.values_list("slug", flat=True))
    existing_by_key: dict[MaterialKey, Material] = {}
    for existing in Material.objects.order_by("id"):
        key = _material_identity_key(existing.subject_id, existing.title, existing.kelas)
        existing_by_key.setdefault(key, existing)

    pending_new_by_key: dict[MaterialKey, Material] = {}
    pending_update_by_key: dict[MaterialKey, Material] = {}
    errors: list[str] = []
    subjects_created = 0

    with transaction.atomic():
        for line_number, row in raw_rows:
            material, is_update, subject_created, key, row_errors = _parse_material_row(
                row,
                line_number,
                levels_by_code,
                subjects_by_key,
                used_subject_slugs,
                used_slugs,
                existing_by_key,
                pending_new_by_key,
            )
            if subject_created:
                subjects_created += 1
            if row_errors:
                errors.extend(row_errors)
            elif material is not None and key is not None:
                if is_update:
                    pending_update_by_key[key] = material
                else:
                    pending_new_by_key[key] = material

        if errors:
            transaction.set_rollback(True)
            return MaterialImportResult(errors=errors)

        to_create = list(pending_new_by_key.values())
        to_update = list(pending_update_by_key.values())
        for material in to_create:
            material.save()
        for material in to_update:
            material.save()

    return MaterialImportResult(
        created=len(to_create),
        updated=len(to_update),
        subjects_created=subjects_created,
    )
