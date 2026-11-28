"""Tes dashboard admin dan generator soal AI (tanpa panggilan jaringan)."""

import json

import pytest
from django.contrib.auth import get_user_model
from django.urls import reverse

from apps.learning.admin_dashboard import dashboard_view
from apps.learning.models import (
    EducationLevel,
    Material,
    Question,
    QuestionGeneration,
    QuestionReport,
    QuizAttempt,
    Subject,
)
from apps.learning.services import question_ai
from apps.accounts.models import StudentProfile
from apps.tutor.services import provider as provider_module
from apps.tutor.services.provider import get_provider

User = get_user_model()
PASSWORD = "AdminKuat2026!"


class FakeResponse:
    def __init__(self, payload):
        self._body = json.dumps(payload).encode("utf-8")

    def read(self):
        return self._body

    def __enter__(self):
        return self

    def __exit__(self, *exc_info):
        return False


@pytest.fixture
def admin_client(client, db):
    user = User.objects.create_superuser(username="admin-ui", password=PASSWORD)
    client.force_login(user)
    return client


@pytest.fixture
def student(db):
    return User.objects.create_user(username="siswa-ui", password=PASSWORD)


@pytest.fixture
def subject(db):
    level = EducationLevel.objects.create(code="SMP", name="SMP", order=2)
    return Subject.objects.create(level=level, name="IPA", slug="ipa")


@pytest.fixture
def material(subject):
    return Material.objects.create(
        subject=subject,
        title="Gaya dan Gerak",
        slug="smp-ipa-gaya-dan-gerak",
        kelas=8,
        topic="Gaya dan Gerak",
        topic_code="SMP-IPA-04",
        content="# Gaya dan Gerak\n\nGaya adalah dorongan atau tarikan.",
    )


def _question(subject, number, status):
    return Question.objects.create(
        source_id=f"test-{number}",
        source_dataset="test",
        level=subject.level,
        subject=subject,
        kelas=8,
        question_text=f"Soal {number}?",
        options=[{"key": "A", "text": "Benar"}, {"key": "B", "text": "Salah"}],
        correct_option="A",
        review_status=status,
    )


def test_dashboard_counts_come_from_models(admin_client, subject, material):
    _question(subject, 1, Question.ReviewStatus.IMPORTED)
    _question(subject, 2, Question.ReviewStatus.VALIDATED)
    _question(subject, 3, Question.ReviewStatus.PUBLISHED)
    user = User.objects.create_user(username="pelapor")
    report = QuestionReport.objects.create(question=Question.objects.first(), user=user)
    QuizAttempt.objects.create(user=user, status=QuizAttempt.Status.SUBMITTED)

    response = admin_client.get(reverse("eduquest_admin_dashboard"))

    assert response.status_code == 200
    stats = response.context["stats"]
    assert stats["materials"] == 1
    assert stats["questions"] == 3
    assert stats["pending_questions"] == 2
    assert stats["open_reports"] == 1
    assert stats["reviewed_percent"] == 33
    activity = response.context["activity"]
    assert activity["total"] == 1
    assert activity["points"][-1]["count"] == 1
    body = response.content.decode()
    assert "Total Materi" in body
    assert "Laporan soal terbaru" in body
    assert report.question.question_text[:20] in body


def test_review_queue_includes_imported_and_validated_questions(admin_client, subject):
    _question(subject, 11, Question.ReviewStatus.IMPORTED)
    _question(subject, 12, Question.ReviewStatus.VALIDATED)
    _question(subject, 13, Question.ReviewStatus.PUBLISHED)

    dashboard = admin_client.get(reverse("eduquest_admin_dashboard"))
    assert "review_status__in=imported,validated" in dashboard.content.decode()

    url = reverse("admin:learning_question_changelist")
    response = admin_client.get(url, {"review_status__in": "imported,validated"})

    assert response.status_code == 200
    body = response.content.decode()
    assert "Soal 11?" in body
    assert "Soal 12?" in body
    assert "Soal 13?" not in body


def test_dashboard_requires_staff_login(client, student):
    client.force_login(student)
    response = client.get(reverse("eduquest_admin_dashboard"))
    assert response.status_code == 302
    assert "/admin/login/" in response["Location"]


def test_admin_per_request_key_defaults_to_gemini(settings, monkeypatch):
    settings.AI_PROVIDER = ""
    settings.AI_API_KEY = ""
    settings.AI_BASE_URL = ""
    settings.AI_MODEL = ""
    settings.AI_MAX_RETRIES = 0
    captured = {}

    def fake_urlopen(request, timeout):
        captured["auth"] = request.get_header("Authorization")
        captured["url"] = request.full_url
        return FakeResponse(
            {"choices": [{"message": {"content": "ok"}, "finish_reason": "stop"}]}
        )

    monkeypatch.setattr(provider_module.urllib.request, "urlopen", fake_urlopen)

    get_provider(api_key="kunci-form").complete(system_prompt="s", user_prompt="u")

    assert captured["auth"] == "Bearer kunci-form"
    assert "generativelanguage.googleapis.com" in captured["url"]


def test_generate_questions_saves_imported_and_audits(material, monkeypatch):
    payload = json.dumps(
        {
            "questions": [
                {
                    "question_text": "Apa itu gaya?",
                    "options": {"A": "Tarikan", "B": "Warna", "C": "Bunyi"},
                    "correct_option": "A",
                    "explanation": "Gaya adalah tarikan atau dorongan.",
                    "hint": "Ingat definisi di materi.",
                    "difficulty": 1,
                }
            ]
        }
    )

    class FakeProvider:
        name = "gemini"
        model = "gemini-test"

        def complete(self, **kwargs):
            return payload

    monkeypatch.setattr(question_ai, "GeminiProvider", lambda api_key=None: FakeProvider())

    result = question_ai.generate_questions(
        material, count=1, difficulty=1, api_key="kunci-rahasia-123"
    )

    question = Question.objects.get()
    assert result.created == 1
    assert question.review_status == Question.ReviewStatus.IMPORTED
    assert question.source_dataset == "ai"
    assert question.correct_option == "A"

    audit = QuestionGeneration.objects.get()
    assert audit.status == "success"
    assert "kunci-rahasia-123" not in audit.prompt_summary
    assert "kunci-rahasia-123" not in audit.raw_output


def test_generate_ai_view_redirects_after_success(admin_client, material, monkeypatch):
    class Result:
        created = 2
        errors = []

    monkeypatch.setattr(
        "apps.learning.admin.generate_questions",
        lambda *args, **kwargs: Result(),
    )

    response = admin_client.post(
        reverse("admin:learning_question_generate_ai"),
        {
            "material": material.pk,
            "count": 2,
            "difficulty": "1",
            "api_key": "kunci-form",
        },
    )

    assert response.status_code == 302
    assert "review_status__exact=imported" in response["Location"]


def test_admin_theme_pages_render(admin_client, material):
    _question(material.subject, 9, Question.ReviewStatus.IMPORTED)
    admin_user = User.objects.get(username="admin-ui")
    profile = StudentProfile.objects.get(user=admin_user)
    profile.education_level = material.subject.level
    profile.kelas = 8
    profile.save()
    pages = [
        reverse("eduquest_admin_dashboard"),
        reverse("admin:learning_material_changelist"),
        reverse("admin:learning_question_changelist"),
        reverse("admin:learning_question_generate_ai") + f"?material={material.pk}",
        reverse("admin:learning_question_import_csv") + f"?material={material.pk}",
        reverse("admin:learning_questionreport_changelist"),
        reverse("admin:learning_quizattempt_changelist"),
        reverse("admin:accounts_studentprofile_changelist"),
        reverse("admin:accounts_studentprofile_change", args=[profile.pk]),
        reverse("admin:learning_material_change", args=[material.pk]),
    ]
    for url in pages:
        response = admin_client.get(url)
        assert response.status_code == 200, url
        body = response.content.decode()
        assert "eq-topbar" in body, url
        assert "admin_theme/css/eduquest_admin.css" in body, url
