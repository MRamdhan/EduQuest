import pytest
from django.contrib.auth import get_user_model
from rest_framework.test import APIClient

from apps.learning.models import (
    EducationLevel,
    Material,
    Question,
    QuestionReport,
    QuizAttempt,
    Subject,
)
from apps.progress.models import UserProgress

User = get_user_model()

PASSWORD = "AdminKuat2026!"


@pytest.fixture
def api():
    return APIClient()


@pytest.fixture
def staff(db):
    return User.objects.create_user(
        username="admin-konten", password=PASSWORD, is_staff=True
    )


@pytest.fixture
def student(db):
    return User.objects.create_user(username="siswa-biasa", password=PASSWORD)


@pytest.fixture
def subject(db):
    level = EducationLevel.objects.create(code="SMP", name="SMP", order=2)
    return Subject.objects.create(level=level, name="IPA", slug="ipa")


@pytest.fixture
def material(subject):
    return Material.objects.create(
        subject=subject,
        title="Gerak dan Gaya",
        slug="smp-ipa-gerak-dan-gaya",
        kelas=8,
        topic="Gerak dan Gaya",
        topic_code="SMP-IPA-04",
        content="# Gerak dan Gaya\n\nIsi materi uji.",
        status=Material.Status.PUBLISHED,
    )


def test_me_exposes_is_staff(api, staff, student):
    api.force_authenticate(staff)
    assert api.get("/api/auth/me/").data["is_staff"] is True

    api.force_authenticate(student)
    assert api.get("/api/auth/me/").data["is_staff"] is False


def test_non_staff_cannot_use_admin_content_api(api, student, subject):
    api.force_authenticate(student)
    assert api.get("/api/admin/materials/").status_code == 403
    response = api.post(
        "/api/admin/materials/",
        {"subject": subject.id, "title": "X", "content": "Y"},
        format="json",
    )
    assert response.status_code == 403


def test_staff_creates_material_from_markdown(api, staff, subject):
    api.force_authenticate(staff)
    markdown = (
        "# Besaran dan Pengukuran\n\n"
        "**ID Topik:** SMP-IPA-01\n"
        "**Kelas:** 7\n"
        "**Referensi:** Buku IPA SMP\n\n"
        "---\n\n"
        "## Besaran Pokok\n\nPanjang, massa, dan waktu.\n"
    )
    response = api.post(
        "/api/admin/materials/",
        {"subject": subject.id, "markdown": markdown},
        format="json",
    )

    assert response.status_code == 201, response.data
    assert response.data["title"] == "Besaran dan Pengukuran"
    assert response.data["topic_code"] == "SMP-IPA-01"
    assert response.data["kelas"] == 7
    assert response.data["question_count"] == 0

    created = Material.objects.get(pk=response.data["id"])
    assert "Besaran Pokok" in created.content
    assert created.slug


def test_staff_creates_question_scoped_to_material(api, staff, material):
    api.force_authenticate(staff)
    response = api.post(
        "/api/admin/questions/",
        {
            "material": material.id,
            "difficulty": 1,
            "question_text": "Apa satuan gaya?",
            "option_a": "Newton",
            "option_b": "Joule",
            "option_c": "Watt",
            "option_d": "Pascal",
            "correct": "A",
            "explanation": "Gaya diukur dalam newton.",
        },
        format="json",
    )

    assert response.status_code == 201, response.data
    question = Question.objects.get(pk=response.data["id"])
    assert question.topic_code == material.topic_code
    assert question.subject_id == material.subject_id
    assert question.level_id == material.subject.level_id
    assert question.kelas == material.kelas
    assert question.correct_option == "A"
    assert [option["key"] for option in question.options] == ["A", "B", "C", "D"]
    assert question.review_status == Question.ReviewStatus.REVIEWED
    assert question.source_dataset == "admin"


def test_staff_imports_csv_scoped_to_material(api, staff, material):
    api.force_authenticate(staff)
    csv_text = (
        "question_text,option_a,option_b,correct\n"
        "Soal satu?,Benar,Salah,A\n"
        "Soal dua?,Salah,Benar,B\n"
    )
    response = api.post(
        "/api/admin/questions/import/",
        {"material": material.id, "csv": csv_text, "review_status": "validated"},
        format="json",
    )

    assert response.status_code == 201, response.data
    assert response.data["created"] == 2
    created = Question.objects.filter(topic_code=material.topic_code)
    assert created.count() == 2
    assert set(created.values_list("review_status", flat=True)) == {"validated"}


def test_csv_template_reflects_material_scope(api, staff, material):
    api.force_authenticate(staff)
    response = api.get(f"/api/admin/questions/import/?material={material.id}")

    assert response.status_code == 200
    assert "question_text" in response.data["columns"]
    header = response.data["csv"].splitlines()[0]
    assert "jenjang" in header


def test_admin_dashboard_api_returns_model_summary(api, staff, material):
    api.force_authenticate(staff)
    response = api.get("/api/admin/dashboard/")

    assert response.status_code == 200
    assert response.data["stats"]["materials"] == 1
    assert "activity" in response.data
    assert "recent_reports" in response.data


def test_admin_dashboard_api_rejects_non_staff(api, student):
    api.force_authenticate(student)

    assert api.get("/api/admin/dashboard/").status_code == 403


def test_admin_ai_generation_api_passes_key_for_one_request(
    api, staff, material, monkeypatch
):
    captured = {}

    class Result:
        created = 2
        errors = []

    def fake_generate_questions(**kwargs):
        captured.update(kwargs)
        return Result()

    monkeypatch.setattr("apps.learning.views.generate_questions", fake_generate_questions)
    api.force_authenticate(staff)

    response = api.post(
        "/api/admin/questions/generate-ai/",
        {
            "material": material.pk,
            "count": 2,
            "difficulty": 1,
            "api_key": "temporary-google-key",
        },
        format="json",
    )

    assert response.status_code == 201
    assert response.data["created"] == 2
    assert captured["api_key"] == "temporary-google-key"
    assert "temporary-google-key" not in response.content.decode()


def test_admin_can_bulk_update_question_review_status(api, staff, subject):
    question = Question.objects.create(
        source_id="bulk-review-test",
        source_dataset="test",
        level=subject.level,
        subject=subject,
        question_text="Soal untuk ditinjau?",
        options=[{"key": "A", "text": "Benar"}, {"key": "B", "text": "Salah"}],
        correct_option="A",
        review_status=Question.ReviewStatus.IMPORTED,
    )
    api.force_authenticate(staff)

    response = api.patch(
        "/api/admin/questions/",
        {"ids": [question.pk], "review_status": "published"},
        format="json",
    )

    assert response.status_code == 200
    assert response.data["updated"] == 1
    question.refresh_from_db()
    assert question.review_status == Question.ReviewStatus.PUBLISHED


def test_admin_can_review_question_reports(api, staff, student, subject):
    question = Question.objects.create(
        source_id="reported-question-test",
        source_dataset="test",
        level=subject.level,
        subject=subject,
        question_text="Soal yang dilaporkan?",
        options=[{"key": "A", "text": "Benar"}, {"key": "B", "text": "Salah"}],
        correct_option="A",
    )
    report = QuestionReport.objects.create(
        question=question,
        user=student,
        reason="wrong_key",
        note="Periksa kunci jawaban.",
    )
    api.force_authenticate(staff)

    listing = api.get("/api/admin/questions/reports/")
    update = api.patch(
        f"/api/admin/questions/reports/{report.pk}/",
        {"status": "reviewed"},
        format="json",
    )

    assert listing.status_code == 200
    assert listing.data[0]["note"] == "Periksa kunci jawaban."
    assert update.status_code == 200
    report.refresh_from_db()
    assert report.status == QuestionReport.Status.REVIEWED


def test_admin_student_and_quiz_history_lists(api, staff, student, material):
    profile = student.student_profile
    profile.education_level = material.subject.level
    profile.kelas = material.kelas
    profile.save()
    UserProgress.objects.create(user=student, xp=25)
    QuizAttempt.objects.create(
        user=student,
        material=material,
        status=QuizAttempt.Status.SUBMITTED,
        total_questions=5,
        correct_count=4,
        percent=80,
    )
    api.force_authenticate(staff)

    students = api.get("/api/admin/students/")
    history = api.get("/api/admin/quiz-history/")

    assert students.status_code == 200
    assert students.data[0]["username"] == student.username
    assert students.data[0]["xp"] == 25
    assert history.status_code == 200
    assert history.data[0]["material"] == material.title
    assert history.data[0]["percent"] == 80
