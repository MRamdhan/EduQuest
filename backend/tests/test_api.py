from datetime import timedelta

import pytest
from django.contrib.auth import get_user_model
from django.utils import timezone
from rest_framework.test import APIClient

from apps.learning.constants import ACHIEVEMENTS
from apps.learning.models import EducationLevel, Material, Question, QuestionReport, Subject
from apps.progress.constants import RANKS
from apps.progress.models import Achievement, Rank, SubjectProgress, UserProgress
from apps.tutor.services.hint_service import generate_hint

User = get_user_model()

PASSWORD = "SiswaKuat2026!"


@pytest.fixture(autouse=True)
def seeded_ranks(db):
    for item in RANKS:
        Rank.objects.update_or_create(code=item["code"], defaults=item)
    for item in ACHIEVEMENTS:
        Achievement.objects.update_or_create(code=item["code"], defaults=item)


@pytest.fixture
def api():
    return APIClient()


@pytest.fixture
def student(db):
    user = User.objects.create_user(username="siswa-test", password=PASSWORD)
    return user


@pytest.fixture
def material(db):
    level = EducationLevel.objects.create(code="SMP", name="SMP", order=2)
    subject = Subject.objects.create(level=level, name="IPA", slug="ipa")
    return Material.objects.create(
        subject=subject,
        title="Gerak dan Gaya",
        slug="smp-ipa-gerak-dan-gaya",
        kelas=8,
        topic="Gerak dan Gaya",
        topic_code="SMP-IPA-04",
        summary="Materi uji.",
        content="# Gerak dan Gaya\n\n## Konsep Gaya\n\nIsi materi uji.",
        status=Material.Status.PUBLISHED,
    )


@pytest.fixture
def questions(material):
    level = material.subject.level
    items = []
    for index in range(1, 9):
        items.append(
            Question.objects.create(
                source_id=f"test-{index}",
                level=level,
                subject=material.subject,
                kelas=material.kelas,
                difficulty=1,
                question_text=f"Soal nomor {index}?",
                options=[
                    {"key": "A", "text": "Jawaban benar"},
                    {"key": "B", "text": "Jawaban salah"},
                    {"key": "C", "text": "Jawaban salah 2"},
                    {"key": "D", "text": "Jawaban salah 3"},
                ],
                correct_option="A",
                explanation="Karena A benar.",
                review_status=Question.ReviewStatus.VALIDATED,
            )
        )
    return items


def start_quiz(api, material, difficulty=None):
    payload = {"material_id": material.pk}
    if difficulty is not None:
        payload["difficulty"] = difficulty
    return api.post("/api/quizzes/", payload, format="json")


def answer(api, attempt_id, question_id, option):
    return api.post(
        f"/api/quizzes/{attempt_id}/answer/",
        {"question_id": question_id, "option": option},
        format="json",
    )


@pytest.mark.django_db
def test_register_login_and_me(api):
    level = EducationLevel.objects.create(code="SMP", name="SMP", order=2)
    response = api.post(
        "/api/auth/register/",
        {
            "username": "baru",
            "password": PASSWORD,
            "password_confirm": PASSWORD,
            "email": "baru@example.com",
            "education_level": "smp",
            "kelas": 8,
        },
        format="json",
    )
    assert response.status_code == 201
    assert response.data["token"]
    assert response.data["user"]["education_level"] == {
        "id": level.pk,
        "code": "SMP",
        "name": "SMP",
    }
    assert response.data["user"]["kelas"] == 8
    assert UserProgress.objects.filter(user__username="baru").exists()

    api.credentials(HTTP_AUTHORIZATION=f"Token {response.data['token']}")
    me = api.get("/api/auth/me/")
    assert me.status_code == 200
    assert me.data["username"] == "baru"
    assert me.data["education_level"]["code"] == "SMP"
    assert me.data["kelas"] == 8

    api.credentials()
    login = api.post(
        "/api/auth/login/",
        {"username": "baru", "password": PASSWORD},
        format="json",
    )
    assert login.status_code == 200
    assert login.data["token"]


@pytest.mark.django_db
def test_register_requires_known_jenjang(api):
    EducationLevel.objects.create(code="SD", name="SD", order=1)

    missing = api.post(
        "/api/auth/register/",
        {
            "username": "tanpa-jenjang",
            "password": PASSWORD,
            "password_confirm": PASSWORD,
            "kelas": 4,
        },
        format="json",
    )
    assert missing.status_code == 400
    assert "education_level" in missing.data

    unknown = api.post(
        "/api/auth/register/",
        {
            "username": "jenjang-asing",
            "password": PASSWORD,
            "password_confirm": PASSWORD,
            "education_level": "S1",
            "kelas": 4,
        },
        format="json",
    )
    assert unknown.status_code == 400
    assert "education_level" in unknown.data
    assert not User.objects.filter(username__in=["tanpa-jenjang", "jenjang-asing"]).exists()


@pytest.mark.django_db
def test_register_requires_kelas_matching_jenjang(api):
    EducationLevel.objects.create(code="SD", name="SD", order=1)

    missing = api.post(
        "/api/auth/register/",
        {
            "username": "tanpa-kelas",
            "password": PASSWORD,
            "password_confirm": PASSWORD,
            "education_level": "SD",
        },
        format="json",
    )
    assert missing.status_code == 400
    assert "kelas" in missing.data

    mismatch = api.post(
        "/api/auth/register/",
        {
            "username": "kelas-asing",
            "password": PASSWORD,
            "password_confirm": PASSWORD,
            "education_level": "SD",
            "kelas": 10,
        },
        format="json",
    )
    assert mismatch.status_code == 400
    assert "kelas" in mismatch.data
    assert not User.objects.filter(username__in=["tanpa-kelas", "kelas-asing"]).exists()


@pytest.mark.django_db
def test_me_can_change_and_clear_jenjang(api, student):
    sd = EducationLevel.objects.create(code="SD", name="SD", order=1)
    sma = EducationLevel.objects.create(code="SMA", name="SMA/SMK", order=3)
    api.force_authenticate(student)

    changed = api.patch(
        "/api/auth/me/", {"education_level": sma.pk}, format="json"
    )
    assert changed.status_code == 200
    assert changed.data["education_level"]["code"] == "SMA"

    cleared = api.patch(
        "/api/auth/me/", {"education_level": None}, format="json"
    )
    assert cleared.status_code == 200
    assert cleared.data["education_level"] is None

    invalid = api.patch(
        "/api/auth/me/", {"education_level": sd.pk, "username": "diubah"}, format="json"
    )
    assert invalid.status_code == 200
    assert invalid.data["username"] == student.username
    assert invalid.data["education_level"]["code"] == "SD"


@pytest.mark.django_db
def test_me_can_change_kelas_within_jenjang(api, student):
    smp = EducationLevel.objects.create(code="SMP", name="SMP", order=2)
    student.student_profile.education_level = smp
    student.student_profile.kelas = 7
    student.student_profile.save(update_fields=["education_level", "kelas"])
    api.force_authenticate(student)

    changed = api.patch("/api/auth/me/", {"kelas": 9}, format="json")
    assert changed.status_code == 200
    assert changed.data["kelas"] == 9

    mismatch = api.patch("/api/auth/me/", {"kelas": 10}, format="json")
    assert mismatch.status_code == 400
    assert "kelas" in mismatch.data

    cleared = api.patch("/api/auth/me/", {"kelas": None}, format="json")
    assert cleared.status_code == 200
    assert cleared.data["kelas"] is None


@pytest.mark.django_db
def test_every_user_gets_student_profile(student):
    assert student.student_profile.education_level is None


@pytest.mark.django_db
def test_levels_endpoint_is_public(api):
    EducationLevel.objects.create(code="SD", name="SD", order=1)

    response = api.get("/api/levels/")

    assert response.status_code == 200
    assert response.data[0]["code"] == "SD"
    assert response.data[0]["kelas_options"] == [1, 2, 3, 4, 5, 6]


@pytest.mark.django_db
def test_start_quiz_returns_lives_and_rank(api, student, material, questions):
    api.force_authenticate(student)
    response = start_quiz(api, material)
    assert response.status_code == 201

    data = response.data
    assert data["lives"] == 3
    assert data["max_lives"] == 3
    assert data["rank"]["name"] == "Bronze"
    assert data["unlocked_difficulty"] == 1
    assert data["levels"][0]["locked"] is False
    assert data["levels"][1]["locked"] is True
    assert data["levels"][2]["locked"] is True
    assert data["attempt"]["target_difficulty"] == 1
    assert len(data["attempt"]["questions"]) == 5
    assert data["next_life_at"] is None

    payload = response.content.decode("utf-8")
    assert "correct_option" not in payload
    assert "explanation" not in payload

    detail = api.get(f"/api/quizzes/{data['attempt']['id']}/")
    assert detail.status_code == 200
    assert detail.data["lives"] == 3
    assert detail.data["next_question"]["id"] == data["attempt"]["questions"][0]["id"]
    assert "correct_option" not in detail.content.decode("utf-8")


@pytest.mark.django_db
def test_correct_answers_award_xp_and_finish_session(api, student, material, questions):
    api.force_authenticate(student)
    started = start_quiz(api, material)
    attempt_id = started.data["attempt"]["id"]
    quiz_questions = started.data["attempt"]["questions"]

    last = None
    for index, question in enumerate(quiz_questions):
        response = answer(api, attempt_id, question["id"], "A")
        assert response.status_code == 200
        assert response.data["correct"] is True
        assert response.data["xp_gained"] == 10
        assert response.data["lives"] == 3
        assert response.data["retry"] is False
        if index < len(quiz_questions) - 1:
            assert response.data["session_ended"] is False
            assert response.data["next_question"]["id"] == quiz_questions[index + 1]["id"]
        last = response

    assert last.data["session_ended"] is True
    assert last.data["summary"]["score"]["correct"] == 5
    assert last.data["summary"]["score"]["percent"] == 100
    assert last.data["summary"]["reward"]["xp_gained"] == 120
    assert last.data["summary"]["adaptation"]["next_difficulty"] == 1
    assert UserProgress.objects.get(user=student).xp == 120

    detail = api.get(f"/api/quizzes/{attempt_id}/")
    assert detail.status_code == 200
    assert detail.data["attempt"]["status"] == "submitted"
    assert detail.data["summary"]["score"]["correct"] == 5
    assert detail.data["attempt"]["questions"][0]["correct_option"] == "A"


@pytest.mark.django_db
def test_wrong_answer_keeps_question_without_hint(api, student, material, questions):
    api.force_authenticate(student)
    started = start_quiz(api, material)
    attempt_id = started.data["attempt"]["id"]
    first = started.data["attempt"]["questions"][0]
    second = started.data["attempt"]["questions"][1]

    response = answer(api, attempt_id, first["id"], "B")
    assert response.status_code == 200
    assert response.data["correct"] is False
    assert response.data["retry"] is True
    assert response.data["revealed"] is False
    assert response.data["session_ended"] is False
    assert response.data["lives"] == 2
    # Hint baru muncul ketika nyawa habis.
    assert response.data["hint"] is None
    assert response.data["correct_option"] is None
    assert response.data["next_question"]["id"] == first["id"]
    assert response.data["next_question"]["attempts"] == 1
    assert response.data["next_question"]["hint_used"] is False
    assert "hint" not in response.data["next_question"]
    assert response.data["next_question"]["id"] != second["id"]
    assert response.data["xp_gained"] == 0

    subject_progress = SubjectProgress.objects.get(user=student, subject=material.subject)
    assert subject_progress.lives == 2
    assert subject_progress.next_life_at is not None

    retry = answer(api, attempt_id, first["id"], "A")
    assert retry.status_code == 200
    assert retry.data["correct"] is True
    assert retry.data["xp_gained"] == 10
    assert retry.data["lives"] == 2
    assert retry.data["next_question"]["id"] == second["id"]
    assert UserProgress.objects.get(user=student).xp == 10


@pytest.mark.django_db
def test_lives_out_reveals_hints_for_every_wrong_attempt(
    api, student, material, questions, settings
):
    settings.AI_PROVIDER = ""

    api.force_authenticate(student)
    started = start_quiz(api, material)
    attempt_id = started.data["attempt"]["id"]
    first, second = [
        item["id"] for item in started.data["attempt"]["questions"][:2]
    ]
    # Kosongkan penjelasan soal kedua untuk menguji fallback.
    Question.objects.filter(pk=second).update(explanation="")

    # Soal 1 salah lalu benar. Soal 2 salah sampai nyawa habis.
    assert answer(api, attempt_id, first, "B").data["retry"] is True
    assert answer(api, attempt_id, first, "A").data["correct"] is True
    assert answer(api, attempt_id, second, "B").data["retry"] is True
    ended = answer(api, attempt_id, second, "C")

    assert ended.status_code == 200
    assert ended.data["lives"] == 0
    assert ended.data["session_ended"] is True
    assert ended.data["revealed"] is True
    summary = ended.data["summary"]
    assert summary["reward"]["ended_early"] is True
    assert summary["score"]["correct"] == 1
    assert summary["score"]["wrong"] == 1
    assert summary["score"]["unanswered"] == 3

    by_order = {item["order"]: item for item in summary["answers"]}
    # Hint diberikan untuk soal yang pernah dijawab salah, termasuk yang
    # akhirnya dijawab benar.
    assert by_order[1]["hint"]
    assert by_order[2]["hint"]
    assert by_order[3]["hint"] == ""
    assert by_order[1]["explanation"] == "Karena A benar."
    # Penjelasan kosong memakai fallback dari opsi yang benar.
    assert by_order[2]["explanation"] == "Jawaban benar: A. Jawaban benar"

    detail = api.get(f"/api/quizzes/{attempt_id}/")
    assert detail.status_code == 200
    detail_answers = {
        item["order"]: item for item in detail.data["summary"]["answers"]
    }
    assert detail_answers[1]["hint"] == by_order[1]["hint"]
    assert detail_answers[2]["hint"] == by_order[2]["hint"]
    assert detail_answers[2]["selected_option"] == "C"


@pytest.mark.django_db
def test_lives_run_out_and_regenerate_after_one_hour(api, student, material, questions):
    api.force_authenticate(student)
    started = start_quiz(api, material)
    attempt_id = started.data["attempt"]["id"]
    quiz_questions = started.data["attempt"]["questions"]
    first = quiz_questions[0]["id"]

    answer(api, attempt_id, first, "B")
    answer(api, attempt_id, first, "C")
    ended = answer(api, attempt_id, first, "D")

    assert ended.status_code == 200
    assert ended.data["lives"] == 0
    assert ended.data["session_ended"] is True
    assert ended.data["summary"]["reward"]["ended_early"] is True
    assert ended.data["summary"]["score"]["wrong"] == 1
    assert ended.data["summary"]["score"]["unanswered"] == 4

    blocked = start_quiz(api, material)
    assert blocked.status_code == 409
    assert blocked.data["code"] == "no_lives_available"

    subject_progress = SubjectProgress.objects.get(user=student, subject=material.subject)
    assert subject_progress.lives == 0
    subject_progress.life_regen_started_at = timezone.now() - timedelta(minutes=5, seconds=1)
    subject_progress.save(update_fields=["life_regen_started_at"])

    subjects = api.get("/api/subjects/")
    assert subjects.status_code == 200
    assert subjects.data[0]["lives"] == 1
    assert subjects.data[0]["seconds_to_next_life"] is not None

    allowed = start_quiz(api, material)
    assert allowed.status_code == 201
    assert allowed.data["lives"] == 1


@pytest.mark.django_db
def test_rank_unlocks_quiz_level(api, student, material, questions):
    api.force_authenticate(student)

    locked = start_quiz(api, material, difficulty=2)
    assert locked.status_code == 403
    assert locked.data["code"] == "level_locked"

    UserProgress.objects.update_or_create(user=student, defaults={"xp": 100})
    unlocked = start_quiz(api, material, difficulty=2)
    assert unlocked.status_code == 201
    assert unlocked.data["rank"]["name"] == "Silver"
    assert unlocked.data["unlocked_difficulty"] == 2
    assert unlocked.data["attempt"]["target_difficulty"] == 2
    assert unlocked.data["levels"][1]["locked"] is False

    still_locked = start_quiz(api, material, difficulty=3)
    assert still_locked.status_code == 403
    assert still_locked.data["code"] == "level_locked"


@pytest.mark.django_db
def test_adaptation_is_capped_by_rank(api, student, material, questions):
    api.force_authenticate(student)
    UserProgress.objects.update_or_create(user=student, defaults={"xp": 100})
    started = start_quiz(api, material)
    attempt_id = started.data["attempt"]["id"]

    last = None
    for question in started.data["attempt"]["questions"]:
        last = answer(api, attempt_id, question["id"], "A")

    assert last.data["summary"]["adaptation"]["action"] == "naik"
    assert last.data["summary"]["adaptation"]["next_difficulty"] == 2


@pytest.mark.django_db
def test_answer_outside_attempt_and_duplicate_answer_are_rejected(api, student, material, questions):
    api.force_authenticate(student)
    started = start_quiz(api, material)
    attempt_id = started.data["attempt"]["id"]
    first = started.data["attempt"]["questions"][0]

    outside = answer(api, attempt_id, 999999, "A")
    assert outside.status_code == 400
    assert outside.data["code"] == "invalid_answer_payload"

    correct = answer(api, attempt_id, first["id"], "A")
    assert correct.status_code == 200

    duplicate = answer(api, attempt_id, first["id"], "A")
    assert duplicate.status_code == 409
    assert duplicate.data["code"] == "question_already_resolved"


@pytest.mark.django_db
def test_lives_are_independent_per_subject(api, student, material, questions):
    other = Subject.objects.create(
        level=material.subject.level,
        name="Matematika",
        slug="matematika",
    )
    api.force_authenticate(student)
    started = start_quiz(api, material)
    first = started.data["attempt"]["questions"][0]
    answer(api, started.data["attempt"]["id"], first["id"], "B")

    subjects = {item["name"]: item for item in api.get("/api/subjects/").data}
    assert subjects["IPA"]["lives"] == 2
    assert subjects["Matematika"]["lives"] == 3
    assert other.pk in {item["id"] for item in subjects.values()}


@pytest.mark.django_db
def test_cannot_skip_unresolved_question(api, student, material, questions):
    api.force_authenticate(student)
    started = start_quiz(api, material)
    attempt_id = started.data["attempt"]["id"]
    first, second = started.data["attempt"]["questions"][:2]

    skipped = answer(api, attempt_id, second["id"], "A")
    assert skipped.status_code == 400
    assert skipped.data["code"] == "invalid_answer_payload"
    assert SubjectProgress.objects.get(user=student, subject=material.subject).lives == 3

    allowed = answer(api, attempt_id, first["id"], "A")
    assert allowed.status_code == 200


@pytest.mark.django_db
def test_progress_and_subject_lives_payload(api, student, material, questions):
    api.force_authenticate(student)
    started = start_quiz(api, material)
    assert started.status_code == 201

    progress = api.get("/api/progress/")
    assert progress.status_code == 200
    assert progress.data["xp"] == 0
    assert progress.data["level"] == 1
    assert progress.data["rank"]["name"] == "Bronze"
    assert "lives" not in progress.data
    assert progress.data["subject_lives"][0]["subject"] == "IPA"
    assert progress.data["subject_lives"][0]["lives"] == 3

    ranks = api.get("/api/ranks/")
    assert ranks.status_code == 200
    assert ranks.data[0]["name"] == "Bronze"
    assert ranks.data[1]["name"] == "Silver"
    assert ranks.data[1]["unlocked_difficulty"] == 2
    assert ranks.data[2]["name"] == "Gold"
    assert ranks.data[2]["unlocked_difficulty"] == 3


@pytest.mark.django_db
def test_materials_can_be_filtered_by_kelas(api, student, material):
    other = Material.objects.create(
        subject=material.subject,
        title="Materi Kelas 7",
        slug="smp-ipa-materi-kelas-7",
        kelas=7,
        content="# Materi\n\nIsi.",
        status=Material.Status.PUBLISHED,
    )
    api.force_authenticate(student)

    filtered = api.get("/api/materials/?level=SMP&kelas=8")
    assert filtered.status_code == 200
    assert [item["id"] for item in filtered.data] == [material.pk]
    assert filtered.data[0]["kelas"] == 8
    assert filtered.data[0]["kelas_label"] == "Kelas 8"

    all_items = api.get("/api/materials/?level=SMP")
    assert {item["id"] for item in all_items.data} == {material.pk, other.pk}

    subjects = api.get("/api/subjects/?level=SMP&kelas=8")
    assert subjects.status_code == 200
    assert [(item["name"], item["material_count"]) for item in subjects.data] == [
        ("IPA", 1)
    ]
    empty = api.get("/api/subjects/?level=SMP&kelas=9")
    assert empty.status_code == 200
    assert empty.data == []

    mismatch = api.get("/api/materials/?level=SMP&kelas=10")
    assert mismatch.status_code == 400

    invalid = api.get("/api/materials/?kelas=13")
    assert invalid.status_code == 400


@pytest.mark.django_db
def test_material_completion_awards_xp_once(api, student, material):
    api.force_authenticate(student)
    token = api.get(f"/api/materials/{material.pk}/").data["reading_token"]
    data = {"reading_token": token}
    first = api.post(f"/api/materials/{material.pk}/complete/", data, format="json")
    second = api.post(f"/api/materials/{material.pk}/complete/", data, format="json")

    assert first.status_code == 200
    assert first.data["xp_gained"] == 15
    assert second.data["xp_gained"] == 0
    assert second.data["already_completed"] is True
    assert UserProgress.objects.get(user=student).xp == 15


@pytest.mark.django_db
def test_hint_service_manual_and_rule_fallback(student, material, questions, settings):
    question = questions[0]
    question.hint = "Manual: ingat rumus gaya."
    question.save(update_fields=["hint"])

    hint, source = generate_hint(student, question, material)
    assert source == "manual"
    assert hint == "Manual: ingat rumus gaya."

    question.hint = ""
    question.save(update_fields=["hint"])
    settings.AI_PROVIDER = ""
    hint, source = generate_hint(student, question, material)
    assert source == "rule"
    assert "Petunjuk" in hint
    assert "Jawaban benar" not in hint


@pytest.mark.django_db
def test_tutor_falls_back_without_provider(api, student, material, settings):
    settings.AI_PROVIDER = ""
    api.force_authenticate(student)
    response = api.post(
        "/api/tutor/ask/",
        {"material_id": material.pk, "question": "Apa itu gaya?"},
        format="json",
    )
    assert response.status_code == 200
    assert response.data["available"] is False
    assert response.data["degraded"] is True
    assert response.data["answer"]


@pytest.mark.django_db
def test_health_and_authentication_required(api):
    assert api.get("/api/health/").status_code == 200
    assert api.get("/api/progress/").status_code == 401


@pytest.mark.django_db
def test_question_report_is_saved_for_admin(api, student, material, questions):
    api.force_authenticate(student)
    started = start_quiz(api, material)
    question = Question.objects.get(pk=started.data["attempt"]["questions"][0]["id"])

    response = api.post(
        f"/api/questions/{question.pk}/report/",
        {"reason": "wrong_key", "note": "Kunci jawaban diduga tertukar."},
        format="json",
    )

    assert response.status_code == 201
    report = QuestionReport.objects.get(pk=response.data["id"])
    assert report.question_id == question.pk
    assert report.user_id == student.pk
    assert report.reason == "wrong_key"
    assert report.status == QuestionReport.Status.OPEN


@pytest.mark.django_db
def test_perfect_quiz_unlocks_first_quiz_and_perfect_score(api, student, material, questions):
    api.force_authenticate(student)
    started = start_quiz(api, material)
    attempt_id = started.data["attempt"]["id"]

    last = None
    for question in started.data["attempt"]["questions"]:
        last = answer(api, attempt_id, question["id"], "A")

    assert last.data["summary"]["score"]["correct"] == 5
    # 5 jawaban benar x 10 XP + first-quiz 20 XP + perfect-score 50 XP.
    assert last.data["summary"]["reward"]["xp_gained"] == 120
    assert UserProgress.objects.get(user=student).xp == 120

    codes = set(
        student.achievements.values_list("achievement__code", flat=True)
    )
    assert codes == {"first-quiz", "perfect-score"}

    progress = api.get("/api/progress/")
    assert {item["code"] for item in progress.data["achievements"]} == {
        "first-quiz",
        "perfect-score",
    }


@pytest.mark.django_db
def test_achievement_xp_is_awarded_to_every_user(api, student, material, questions):
    api.force_authenticate(student)
    started = start_quiz(api, material)
    attempt_id = started.data["attempt"]["id"]
    for question in started.data["attempt"]["questions"]:
        answer(api, attempt_id, question["id"], "A")

    other = User.objects.create_user(username="siswa-lain", password=PASSWORD)
    api.force_authenticate(other)
    started = start_quiz(api, material)
    attempt_id = started.data["attempt"]["id"]
    for question in started.data["attempt"]["questions"]:
        answer(api, attempt_id, question["id"], "A")

    # User kedua juga mendapat XP achievement yang sama.
    assert UserProgress.objects.get(user=other).xp == 120
    assert other.achievements.filter(achievement__code="perfect-score").exists()


@pytest.mark.django_db
def test_material_explorer_unlocks_after_five_materials(api, student, material):
    api.force_authenticate(student)
    materials = [material]
    for index in range(2, 6):
        materials.append(
            Material.objects.create(
                subject=material.subject,
                title=f"Materi Tambahan {index}",
                slug=f"smp-ipa-materi-tambahan-{index}",
                content="# Materi\n\nIsi.",
                status=Material.Status.PUBLISHED,
            )
        )

    for item in materials:
        token = api.get(f"/api/materials/{item.pk}/").data["reading_token"]
        response = api.post(f"/api/materials/{item.pk}/complete/", {"reading_token": token}, format="json")
        assert response.status_code == 200

    # 5 materi x 15 XP + material-explorer 30 XP.
    assert UserProgress.objects.get(user=student).xp == 105
    assert student.achievements.filter(achievement__code="material-explorer").exists()


@pytest.mark.django_db
def test_start_quiz_top_class_falls_back_to_same_jenjang(api, student, seeded_ranks):
    sd_level = EducationLevel.objects.create(code="SD", name="SD", order=1)
    sd_subject = Subject.objects.create(level=sd_level, name="IPA", slug="ipa-sd")
    kelas6_material = Material.objects.create(
        subject=sd_subject,
        title="IPA Kelas 6",
        slug="ipa-kelas-6",
        kelas=6,
        content="# IPA\n\nIsi materi.",
        status=Material.Status.PUBLISHED,
    )
    opts = [{"key": "A", "text": "Benar"}, {"key": "B", "text": "Salah"}]
    for i in range(5):
        Question.objects.create(
            source_id=f"sd-k4-{i}",
            level=sd_level,
            subject=sd_subject,
            kelas=4,
            difficulty=1,
            question_text=f"Soal kelas 4 #{i}",
            options=opts,
            correct_option="A",
            review_status=Question.ReviewStatus.VALIDATED,
        )

    api.force_authenticate(student)
    response = start_quiz(api, kelas6_material)
    assert response.status_code == 201
    assert response.data["attempt"]["selection_fallback"] is True
    assert len(response.data["attempt"]["questions"]) == 5
