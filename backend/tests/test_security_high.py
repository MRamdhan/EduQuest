"""Regression coverage for the six high-priority audit findings."""

import io
import runpy
import secrets
from urllib.request import HTTPRedirectHandler

import pytest
from django.contrib import admin
from django.contrib.auth import get_user_model
from django.contrib.auth.models import Permission
from django.core.exceptions import ImproperlyConfigured
from django.core.management import call_command, CommandError
from django.test import override_settings
from rest_framework.test import APIClient

from apps.learning.models import EducationLevel, Material, Question, QuestionReport, Subject
from apps.tutor.services.provider import GeminiProvider, get_provider

User = get_user_model()


@pytest.fixture
def limited_staff(db):
    return User.objects.create_user(username="limited", is_staff=True)


def test_staff_without_permissions_cannot_browse_or_write(limited_staff, client):
    api = APIClient()
    api.force_authenticate(limited_staff)
    for path in ("students", "quiz-history", "dashboard", "questions/reports",
                 "materials", "materials/export-csv", "questions", "subjects"):
        assert api.get(f"/api/admin/{path}/").status_code == 403, path
    for path in ("questions/generate-ai", "questions/import", "materials/import",
                 "questions", "subjects", "materials"):
        assert api.post(f"/api/admin/{path}/", {}, format="json").status_code == 403, path
    for path in ("materials/1", "subjects/1", "questions/1"):
        assert api.delete(f"/api/admin/{path}/").status_code == 403
        assert api.patch(f"/api/admin/{path}/", {}, format="json").status_code == 403
    client.force_login(limited_staff)
    response = client.get("/admin/")
    assert response.status_code == 200
    assert "recent_reports" not in response.context


def test_view_only_permission_cannot_delete_or_export_students(limited_staff):
    limited_staff.user_permissions.add(Permission.objects.get(
        content_type__app_label="learning", codename="view_material"
    ))
    level = EducationLevel.objects.create(code="SMP", name="SMP")
    subject = Subject.objects.create(level=level, name="IPA", slug="ipa")
    material = Material.objects.create(subject=subject, title="Dummy", content="Uji")
    api = APIClient()
    api.force_authenticate(limited_staff)
    url = f"/api/admin/materials/{material.pk}/"
    assert api.get(url).status_code == 200
    assert api.head(url).status_code == 200
    assert api.delete(url).status_code == 403
    assert api.patch(url, {"title": "Baru"}, format="json").status_code == 403
    assert api.get("/api/admin/students/").status_code == 403
    material.refresh_from_db()
    assert material.title == "Dummy"


def test_read_only_staff_cannot_run_admin_bulk_changes(limited_staff, rf):
    request = rf.get("/admin/")
    request.user = limited_staff
    limited_staff.user_permissions.add(*Permission.objects.filter(
        content_type__app_label="learning", codename__startswith="view_"
    ))
    for model in (Material, Question, QuestionReport):
        model_admin = admin.site.get_model_admin(model)
        assert model_admin.has_view_permission(request)
        assert not model_admin.get_actions(request)


def test_import_cannot_bypass_change_permission(limited_staff):
    limited_staff.user_permissions.add(*Permission.objects.filter(
        content_type__app_label="learning", codename__in=["add_material", "add_subject"]
    ))
    api = APIClient()
    api.force_authenticate(limited_staff)
    url = "/api/admin/materials/import/"
    assert api.get(url).status_code == 200
    assert api.post(url, {"csv": "test"}, format="json").status_code == 403


@pytest.mark.parametrize("payload", [
    '<img src="x" onerror="alert(1)">',
    '<svg onload="alert(1)"><script>alert(1)</script></svg>',
    '<a href="java&#x73;cript:alert(1)">klik</a>',
    '<iframe srcdoc="hello"></iframe><script>alert(1)</script>',
    '[x](javascript:alert)',
    '<img src="data:text/html,bad" style="position:fixed">',
])
def test_material_removes_active_html(payload):
    html = Material(content=payload).content_html.lower()
    for forbidden in ("onerror", "onload", "<svg", "javascript:", "<script",
                      "<iframe", "data:text", "style="):
        assert forbidden not in html


def test_material_preserves_lesson_formatting():
    html = Material(content=(
        "# Bab 1\n\n**rumus** $x^2$\n\n[a](https://example.test/x)\n\n"
        "| A | B |\n|---|---|\n| 1 | 2 |\n\n```\n1 < 2\n```"
    )).content_html
    for fragment in ("<h1>Bab 1</h1>", "<strong>rumus</strong>", "$x^2$",
                     'href="https://example.test/x"', "<table>", "<code>1 &lt; 2"):
        assert fragment in html


@pytest.mark.parametrize("factory", [GeminiProvider, get_provider])
def test_personal_gemini_key_cannot_follow_other_provider_or_redirect(factory, settings, monkeypatch):
    settings.AI_PROVIDER = "openai-compatible"
    settings.AI_BASE_URL = "https://other.invalid/v1"
    settings.AI_MODEL = "other-model"
    provider = factory(api_key="dummy-form-key")
    assert provider.model == GeminiProvider.default_model

    def capture(request):
        assert request.full_url == GeminiProvider.default_base_url + "/chat/completions"
        assert request.get_header("Authorization") == "Bearer dummy-form-key"
        redirected = HTTPRedirectHandler().redirect_request(
            request, None, 302, "Found", {}, "https://other.invalid/"
        )
        assert not redirected.has_header("Authorization")
        return {"choices": [{"message": {"content": "OK"}}]}

    monkeypatch.setattr(provider, "_send", capture)
    assert provider.complete(system_prompt="s", user_prompt="u") == "OK"


@pytest.mark.django_db
def test_seed_is_reference_only_by_default_and_blocks_production_users(settings):
    settings.DEBUG = False
    call_command("seed_demo")
    assert EducationLevel.objects.exists()
    assert not User.objects.exists()
    with pytest.raises(CommandError):
        call_command("seed_demo", "--with-users")
    assert not User.objects.exists()


@pytest.mark.django_db
def test_local_seed_requires_private_passwords_and_never_prints_them(settings, monkeypatch):
    settings.DEBUG = True
    output = io.StringIO()
    monkeypatch.delenv("EDUQUEST_DEMO_ADMIN_PASSWORD", raising=False)
    with pytest.raises(CommandError):
        call_command("seed_demo", "--with-users", stdout=output)
    passwords = [secrets.token_urlsafe(24) for _ in range(2)]
    monkeypatch.setenv("EDUQUEST_DEMO_STUDENT_PASSWORD", passwords[0])
    monkeypatch.setenv("EDUQUEST_DEMO_ADMIN_PASSWORD", passwords[1])
    call_command("seed_demo", "--with-users", stdout=output)
    assert User.objects.get(username="siswa").check_password(passwords[0])
    assert User.objects.get(is_superuser=True).check_password(passwords[1])
    assert all(password not in output.getvalue() for password in passwords)


def load_config(monkeypatch, settings):
    monkeypatch.setenv("PYTHON_DOTENV_DISABLED", "1")
    return runpy.run_path(str(settings.BASE_DIR / "config" / "settings.py"))


@pytest.mark.parametrize("key", ["", "short", "a" * 60])
def test_missing_or_weak_production_secret_fails_closed(monkeypatch, settings, key):
    monkeypatch.delenv("DJANGO_DEBUG", raising=False)
    monkeypatch.setenv("DJANGO_SECRET_KEY", key)
    with pytest.raises(ImproperlyConfigured):
        load_config(monkeypatch, settings)


def test_default_production_enforces_https_and_restricts_origins(monkeypatch, settings, client):
    for key in ("DJANGO_DEBUG", "CORS_ALLOWED_ORIGINS", "DJANGO_CSRF_TRUSTED_ORIGINS"):
        monkeypatch.delenv(key, raising=False)
    cfg = load_config(monkeypatch, settings)
    assert not cfg["DEBUG"] and not cfg["CORS_ALLOW_ALL_ORIGINS"]
    assert cfg["CORS_ALLOWED_ORIGINS"] == cfg["CSRF_TRUSTED_ORIGINS"] == []
    assert cfg["SESSION_COOKIE_SECURE"] and cfg["CSRF_COOKIE_SECURE"]
    assert cfg["SECURE_SSL_REDIRECT"] and cfg["SECURE_HSTS_SECONDS"] > 0
    with override_settings(SECURE_SSL_REDIRECT=cfg["SECURE_SSL_REDIRECT"],
                           SECURE_HSTS_SECONDS=cfg["SECURE_HSTS_SECONDS"]):
        assert client.get("/api/health/")["Location"] == "https://testserver/api/health/"
        response = client.get("/api/health/", secure=True)
        assert response.status_code == 200
        assert "max-age=" in response["Strict-Transport-Security"]


def test_local_http_keeps_explicit_cors_allowlist(monkeypatch, settings, client):
    monkeypatch.setenv("DJANGO_DEBUG", "true")
    origin = "http://localhost:5173"
    monkeypatch.setenv("CORS_ALLOWED_ORIGINS", origin)
    cfg = load_config(monkeypatch, settings)
    assert not cfg["SECURE_SSL_REDIRECT"] and not cfg["CORS_ALLOW_ALL_ORIGINS"]
    with override_settings(CORS_ALLOWED_ORIGINS=cfg["CORS_ALLOWED_ORIGINS"]):
        assert client.get("/api/health/", HTTP_ORIGIN=origin)["Access-Control-Allow-Origin"] == origin
        assert "Access-Control-Allow-Origin" not in client.get(
            "/api/health/", HTTP_ORIGIN="https://other.invalid"
        )
