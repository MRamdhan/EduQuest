"""Import materi dan bank soal dari file JSON terstruktur ke database EduQuest."""

from __future__ import annotations

import json
from pathlib import Path

from django.core.management.base import BaseCommand, CommandError
from django.db import transaction

from apps.learning.models import EducationLevel, Material, Subject
from apps.learning.services.content_service import ensure_levels
from apps.learning.models import Question


class Command(BaseCommand):
    help = "Mengimpor satu materi beserta daftar soalnya dari file JSON."

    def add_arguments(self, parser):
        parser.add_argument(
            "json_path",
            type=str,
            help="Path ke file JSON materi, atau folder berisi banyak file JSON.",
        )

    def handle(self, *args, **options):
        json_path = Path(options["json_path"])
        if not json_path.exists():
            raise CommandError(f"File tidak ditemukan: {json_path}")

        if json_path.is_dir():
            files = sorted(json_path.glob("*.json"))
            if not files:
                raise CommandError(f"Tidak ada file JSON di folder: {json_path}")
            for file in files:
                self._import_file(file)
            return

        self._import_file(json_path)

    @transaction.atomic
    def _import_file(self, json_path: Path):
        data = json.loads(json_path.read_text(encoding="utf-8"))
        ensure_levels()

        level_code = data.get("level_code", "SMA")
        level = EducationLevel.objects.filter(code=level_code).first()
        if level is None:
            raise CommandError(f"EducationLevel '{level_code}' tidak ditemukan.")

        subject_name = data["subject_name"]
        subject, _ = Subject.objects.get_or_create(
            level=level,
            name=subject_name,
        )

        mat_data = data["material"]
        material, created = Material.objects.update_or_create(
            slug=mat_data["slug"],
            defaults={
                "subject": subject,
                "title": mat_data["title"],
                "kelas": mat_data.get("kelas", 12),
                "topic": mat_data.get("topic", ""),
                "topic_code": mat_data.get("topic_code", ""),
                "summary": mat_data.get("summary", ""),
                "content": mat_data["content"],
                "source": mat_data.get("source", ""),
                "estimated_minutes": mat_data.get("estimated_minutes", 15),
                "order": mat_data.get("order", 1),
                "status": mat_data.get("status", Material.Status.PUBLISHED),
            },
        )

        q_count = 0
        for q in data.get("questions", []):
            Question.objects.update_or_create(
                source_id=q["source_id"],
                defaults={
                    "source_dataset": data.get("source_dataset", "kemendikbud_bs_xii"),
                    "source_title": mat_data.get("source", ""),
                    "license": data.get("license", "Kemendikbudristek (Edukasi)"),
                    "level": level,
                    "subject": subject,
                    "material": material,
                    "kelas": mat_data.get("kelas", 12),
                    "mapel_asli": subject_name,
                    "topic": mat_data.get("topic", ""),
                    "topic_code": mat_data.get("topic_code", ""),
                    "concept_tags": q.get("concept_tags", []),
                    "difficulty": q.get("difficulty", 1),
                    "difficulty_source": "manual_curated",
                    "question_type": "multiple_choice",
                    "question_text": q["question_text"],
                    "options": q["options"],
                    "correct_option": q["correct_option"],
                    "explanation": q.get("explanation", ""),
                    "hint": q.get("hint", ""),
                    "review_status": Question.ReviewStatus.PUBLISHED,
                    "is_active": True,
                },
            )
            q_count += 1

        action = "Dibuat" if created else "Diperbarui"
        self.stdout.write(
            self.style.SUCCESS(
                f"{action}: Materi '{material.title}' (Kelas {material.kelas}, {subject_name}) + {q_count} soal."
            )
        )
