"""Menyiapkan data awal untuk demo lokal."""

from __future__ import annotations

import os

from django.conf import settings
from django.contrib.auth import get_user_model
from django.contrib.auth.password_validation import validate_password
from django.core.exceptions import ValidationError
from django.core.management.base import BaseCommand, CommandError
from django.db import transaction

from apps.accounts.models import StudentProfile
from apps.learning.constants import ACHIEVEMENTS, is_valid_kelas
from apps.learning.services.content_service import ensure_levels
from apps.progress.constants import RANKS
from apps.progress.models import Achievement, Rank
from apps.progress.services import get_or_create_progress

User = get_user_model()


class Command(BaseCommand):
    help = "Membuat jenjang, achievement, dan akun demo lokal."

    def add_arguments(self, parser):
        parser.add_argument("--no-users", action="store_true", help="Hanya siapkan data referensi.")
        parser.add_argument("--username", default="siswa")
        parser.add_argument("--with-users", action="store_true", help="Buat akun lokal dengan sandi dari environment.")
        parser.add_argument("--kelas", type=int, default=8, help="Kelas untuk akun demo siswa.")
        parser.add_argument("--admin-username", default="admin")

    @transaction.atomic
    def handle(self, *args, **options):
        levels = ensure_levels()

        for item in ACHIEVEMENTS:
            Achievement.objects.update_or_create(code=item["code"], defaults=item)

        for item in RANKS:
            Rank.objects.get_or_create(code=item["code"], defaults=item)

        self.stdout.write(self.style.SUCCESS("Jenjang, rank, dan achievement siap."))

        if options["no_users"] or not options["with_users"]:
            return
        if not settings.DEBUG:
            raise CommandError("Akun demo hanya boleh dibuat dalam mode debug lokal.")
        student_password = os.getenv("EDUQUEST_DEMO_STUDENT_PASSWORD")
        admin_password = os.getenv("EDUQUEST_DEMO_ADMIN_PASSWORD")
        if not student_password or not admin_password or student_password == admin_password:
            raise CommandError("Tetapkan EDUQUEST_DEMO_STUDENT_PASSWORD dan EDUQUEST_DEMO_ADMIN_PASSWORD yang berbeda.")
        if options["username"].casefold() == options["admin_username"].casefold():
            raise CommandError("Nama akun siswa dan admin harus berbeda.")
        try:
            validate_password(student_password, user=User(username=options["username"]))
            validate_password(admin_password, user=User(username=options["admin_username"]))
        except ValidationError as exc:
            raise CommandError(" ".join(exc.messages)) from exc

        student, created = User.objects.get_or_create(
            username=options["username"],
            defaults={"first_name": "Siswa Demo"},
        )
        if created:
            student.set_password(student_password)
            student.save()
        profile, _ = StudentProfile.objects.get_or_create(user=student)
        changed = []
        if profile.education_level_id is None:
            profile.education_level = levels.get("SMP")
            changed.append("education_level")
        if profile.kelas is None:
            if not is_valid_kelas(profile.education_level.code, options["kelas"]):
                raise CommandError(
                    f"Kelas {options['kelas']} tidak sesuai untuk jenjang "
                    f"{profile.education_level.name}."
                )
            profile.kelas = options["kelas"]
            changed.append("kelas")
        if changed:
            profile.save(update_fields=[*changed, "updated_at"])
        get_or_create_progress(student)

        admin, admin_created = User.objects.get_or_create(
            username=options["admin_username"],
            defaults={"is_staff": True, "is_superuser": True, "first_name": "Admin"},
        )
        if admin_created:
            admin.set_password(admin_password)
            admin.is_staff = True
            admin.is_superuser = True
            admin.save()

        self.stdout.write("Seed akun lokal selesai. Sandi akun lama tidak diubah.")
