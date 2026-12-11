"""Regression checks for student visibility, CSV and concurrent login."""
import csv
import io
from concurrent.futures import ThreadPoolExecutor
from threading import Barrier
from unittest.mock import patch

import pytest
from django.contrib.auth import get_user_model
from django.core.files.uploadedfile import SimpleUploadedFile, TemporaryUploadedFile
from django.db import connections
from django.urls import reverse
from rest_framework.authtoken.models import Token
from rest_framework.test import APIClient

from apps.learning.models import EducationLevel, Material, Question, Subject
from apps.learning.services.material_export import (
    TEXT_PREFIX, export_materials_csv, imported_text, spreadsheet_text,
)
from apps.learning.services.material_import import import_materials_csv
from apps.learning.services.question_import import MAX_BYTES

User = get_user_model()


@pytest.fixture
def subject(db):
    level = EducationLevel.objects.create(code="SMP", name="SMP")
    return Subject.objects.create(level=level, name="IPA", slug="ipa")


def test_student_sees_only_published_prerequisites(subject):
    lesson = Material.objects.create(subject=subject, title="Main", slug="main", content="Isi")
    for status in ("published", "draft", "archived"):
        item = Material.objects.create(subject=subject, title=status, slug=status, status=status)
        lesson.prerequisites.add(item)
    api = APIClient()
    api.force_authenticate(User.objects.create_user(username="student"))
    url = f"/api/materials/{lesson.pk}/"
    result = api.get(url)
    assert result.status_code == 200
    assert [p["title"] for p in result.data["prerequisites"]] == ["published"]
    Material.objects.filter(slug="published").update(status="draft")
    assert api.get(url).data["prerequisites"] == []
    assert lesson.prerequisites.count() == 3


@pytest.mark.django_db
def test_large_upload_rejected_before_reading(client):
    client.force_login(User.objects.create_user(username="admin", is_staff=True, is_superuser=True))
    file = SimpleUploadedFile("bank.csv", b"x" * (MAX_BYTES + 1), content_type="text/csv")
    with patch.object(TemporaryUploadedFile, "read", side_effect=AssertionError("oversized read")):
        result = client.post(reverse("admin:learning_question_import_csv"), {"csv_file": file})
    assert result.status_code == 200
    assert "terlalu besar" in result.content.decode()
    assert not Question.objects.exists()


@pytest.mark.django_db
def test_invalid_admin_csv_fields_return_errors(client):
    client.force_login(User.objects.create_user(username="admin", is_staff=True, is_superuser=True))
    url = reverse("admin:learning_question_import_csv")
    assert client.get(url, {"material": "²"}).status_code == 400
    csv_text = b"jenjang,mapel,question_text,option_a,option_b,correct\nSMP,IPA," + b"x" * 150000 + b",a,b,A"
    result = client.post(url, {"csv_file": SimpleUploadedFile("bank.csv", csv_text)})
    assert result.status_code == 200 and result.context["result"].errors


@pytest.mark.parametrize("text", [
    "=1+1", "+123", "-1", "@SUM(A1)", "\t=2", "\r\n-3", " \ufeff+4", "＝6", "'\u200b=7",
])
def test_csv_neutralizes_formula_prefixes_reversibly(text):
    escaped = spreadsheet_text(text)
    assert escaped.startswith(TEXT_PREFIX)
    assert imported_text(escaped) == text


def test_spreadsheet_safe_csv_round_trips_markdown(subject):
    lesson = Material.objects.create(
        subject=subject, title="=1+1", slug="test", kelas=8, topic="@judul",
        summary='+teks, "kutipan"', content="- Satu\n- Dua\n\nHasil = 2",
    )
    raw, count = export_materials_csv([lesson])
    assert count == 1
    row = next(csv.DictReader(io.StringIO(raw)))
    for key in ("title", "topic", "summary", "content"):
        assert row[key].startswith("'")
    result = import_materials_csv(raw.encode())
    assert result.ok and result.updated == 1 and not result.created
    saved = Material.objects.get()
    for key in ("title", "topic", "summary", "content"):
        assert getattr(saved, key) == getattr(lesson, key)


@pytest.mark.django_db(transaction=True)
def test_overlapping_logins_share_one_fresh_token_and_later_login_rotates():
    user = User.objects.create_user(username="simultaneous")
    old = Token.objects.create(user=user).key
    barrier = Barrier(2, timeout=15)

    def authenticated(**kwargs):
        barrier.wait()
        return user

    def login(_):
        try:
            result = APIClient().post("/api/auth/login/", {
                "username": user.username, "password": "dummy",
            }, format="json")
            assert result.status_code == 200, result.data
            return result.data["token"]
        finally:
            connections.close_all()

    with patch("apps.accounts.serializers.authenticate", side_effect=authenticated):
        with ThreadPoolExecutor(max_workers=2) as pool:
            tokens = list(pool.map(login, range(2)))
    assert tokens[0] == tokens[1] == Token.objects.get(user=user).key
    assert tokens[0] != old
    with patch("apps.accounts.serializers.authenticate", return_value=user):
        later = APIClient().post("/api/auth/login/", {
            "username": user.username, "password": "dummy",
        }, format="json")
    assert later.data["token"] != tokens[0]
    assert Token.objects.get(user=user).key == later.data["token"]


@pytest.mark.django_db
def test_rotation_failure_does_not_destroy_existing_token():
    from apps.accounts.views import _rotate_token
    from django.utils import timezone

    user = User.objects.create_user(username="rollback")
    old = Token.objects.create(user=user).key
    with patch.object(Token.objects, "create", side_effect=RuntimeError("dummy")):
        with pytest.raises(RuntimeError):
            _rotate_token(user, timezone.now())
    assert Token.objects.get(user=user).key == old
