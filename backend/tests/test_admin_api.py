import pytest
from django.contrib.auth import get_user_model
from django.contrib.auth.models import Permission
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
    user = User.objects.create_user(
        username="admin-konten", password=PASSWORD, is_staff=True
    )
    user.user_permissions.add(*Permission.objects.filter(content_type__app_label="learning"))
    user.user_permissions.add(Permission.objects.get(
        content_type__app_label="accounts", codename="view_studentprofile"
    ))
    return user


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


def test_material_without_topic_code_stays_linked_to_new_questions(api, staff, subject):
    """Materi tanpa ID Topik tetap tersinkron dengan soal yang dibuat dari form."""
    api.force_authenticate(staff)
    created = api.post(
        "/api/admin/materials/",
        {
            "subject": subject.id,
            "title": "Materi Tanpa Kode Topik",
            "content": "# Materi Tanpa Kode Topik\n\nIsi materi uji.",
        },
        format="json",
    )

    assert created.status_code == 201, created.data
    assert created.data["topic_code"].startswith("ADM-")

    question = api.post(
        "/api/admin/questions/",
        {
            "material": created.data["id"],
            "question_text": "Soal untuk materi tanpa kode topik?",
            "option_a": "Benar",
            "option_b": "Salah",
            "correct": "A",
        },
        format="json",
    )
    assert question.status_code == 201, question.data

    listing = api.get(f"/api/admin/questions/?material={created.data['id']}")
    assert [item["id"] for item in listing.data] == [question.data["id"]]

    materials = api.get("/api/admin/materials/")
    row = next(item for item in materials.data if item["id"] == created.data["id"])
    assert row["question_count"] == 1


def test_legacy_material_without_topic_code_only_lists_its_questions(api, staff, subject):
    material = Material.objects.create(
        subject=subject,
        title="Materi Lama",
        slug="smp-ipa-materi-lama",
        kelas=8,
        topic="Materi Lama",
        content="# Materi Lama\n\nIsi materi lama.",
    )
    related = Question.objects.create(
        source_id="legacy-related",
        source_dataset="test",
        level=subject.level,
        subject=subject,
        kelas=8,
        topic="Materi Lama",
        question_text="Soal milik materi lama?",
        options=[{"key": "A", "text": "Benar"}, {"key": "B", "text": "Salah"}],
        correct_option="A",
    )
    Question.objects.create(
        source_id="legacy-unrelated",
        source_dataset="test",
        level=subject.level,
        subject=subject,
        kelas=8,
        topic="Topik Lain",
        topic_code="SMP-IPA-99",
        question_text="Soal topik lain?",
        options=[{"key": "A", "text": "Benar"}, {"key": "B", "text": "Salah"}],
        correct_option="A",
    )
    api.force_authenticate(staff)

    listing = api.get(f"/api/admin/questions/?material={material.pk}")

    assert listing.status_code == 200
    assert [item["id"] for item in listing.data] == [related.pk]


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


def test_admin_grouped_materials_counts_published_only_with_pagination(api, staff, subject):
    api.force_authenticate(staff)

    # Buat subjek kedua
    subject2 = Subject.objects.create(
        level=subject.level,
        name="Ilmu Pengetahuan Sosial",
        slug="smp-ips",
        icon="🧭",
    )

    # Subject 1 (subject): 1 published, 1 draft
    Material.objects.create(
        subject=subject,
        title="Materi IPA Terbit",
        slug="smp-ipa-terbit",
        kelas=7,
        content="# Materi IPA Terbit",
        status=Material.Status.PUBLISHED,
    )
    Material.objects.create(
        subject=subject,
        title="Materi IPA Draf",
        slug="smp-ipa-draf",
        kelas=7,
        content="# Materi IPA Draf",
        status=Material.Status.DRAFT,
    )

    # Subject 2: 1 draft saja
    Material.objects.create(
        subject=subject2,
        title="Materi IPS Draf",
        slug="smp-ips-draf",
        kelas=7,
        content="# Materi IPS Draf",
        status=Material.Status.DRAFT,
    )

    response = api.get("/api/admin/materials/?grouped=1&page=1&page_size=1")
    assert response.status_code == 200
    data = response.data
    assert data["count"] >= 2
    assert data["total_pages"] >= 2
    assert data["page"] == 1
    assert len(data["results"]) == 1

    # Ambil semua grup dengan page_size lebih besar
    response_all = api.get("/api/admin/materials/?grouped=1&page_size=10")
    groups = {g["subject_id"]: g for g in response_all.data["results"]}

    ipa_group = groups[subject.id]
    # Jumlah materi di mapel HANYA menghitung status terbit sesuai instruksi
    assert ipa_group["material_count"] == 1
    assert ipa_group["published_count"] == 1
    assert ipa_group["draft_count"] == 1
    assert len(ipa_group["materials"]) == 2

    ips_group = groups[subject2.id]
    assert ips_group["material_count"] == 0
    assert ips_group["published_count"] == 0
    assert ips_group["draft_count"] == 1


def test_admin_can_edit_and_delete_material(api, staff, subject):
    api.force_authenticate(staff)
    material = Material.objects.create(
        subject=subject,
        title="Materi Sebelum Edit",
        slug="smp-ipa-sebelum-edit",
        kelas=7,
        content="# Isi sebelum edit",
        status=Material.Status.DRAFT,
    )

    # Edit
    edit_resp = api.patch(
        f"/api/admin/materials/{material.id}/",
        {"title": "Materi Setelah Edit", "status": "published"},
        format="json",
    )
    assert edit_resp.status_code == 200
    material.refresh_from_db()
    assert material.title == "Materi Setelah Edit"
    assert material.status == Material.Status.PUBLISHED

    # Delete
    del_resp = api.delete(f"/api/admin/materials/{material.id}/")
    assert del_resp.status_code == 200
    assert not Material.objects.filter(id=material.id).exists()


def test_admin_can_edit_and_delete_question(api, staff, subject, material):
    api.force_authenticate(staff)
    question = Question.objects.create(
        source_id="test-q-crud",
        source_dataset="test",
        level=subject.level,
        subject=subject,
        material=material,
        question_text="Soal sebelum edit?",
        options=[{"key": "A", "text": "Opsi A"}, {"key": "B", "text": "Opsi B"}],
        correct_option="A",
    )

    # Edit
    edit_resp = api.patch(
        f"/api/admin/questions/{question.id}/",
        {
            "question_text": "Soal setelah edit?",
            "option_a": "Opsi A baru",
            "option_b": "Opsi B baru",
            "correct": "B",
        },
        format="json",
    )
    assert edit_resp.status_code == 200
    question.refresh_from_db()
    assert question.question_text == "Soal setelah edit?"
    assert question.correct_option == "B"

    # Delete
    del_resp = api.delete(f"/api/admin/questions/{question.id}/")
    assert del_resp.status_code == 200
    assert not Question.objects.filter(id=question.id).exists()


def test_admin_can_create_update_and_delete_subject(api, staff, subject, material):
    api.force_authenticate(staff)
    level = subject.level

    create_resp = api.post(
        "/api/admin/subjects/",
        {"level": level.id, "name": "Matematika", "icon": "🔢"},
        format="json",
    )
    assert create_resp.status_code == 201, create_resp.data
    created = Subject.objects.get(pk=create_resp.data["id"])
    assert created.slug == "matematika"
    assert created.level_id == level.id
    assert created.icon == "🔢"

    duplicate = api.post(
        "/api/admin/subjects/",
        {"level": level.id, "name": "matematika"},
        format="json",
    )
    assert duplicate.status_code == 400

    edit_resp = api.patch(
        f"/api/admin/subjects/{created.id}/",
        {"name": "Matematika Lanjut", "icon": "📐"},
        format="json",
    )
    assert edit_resp.status_code == 200
    created.refresh_from_db()
    assert created.name == "Matematika Lanjut"
    assert created.slug == "matematika-lanjut"
    assert created.icon == "📐"

    list_resp = api.get(f"/api/admin/subjects/?level={level.code}")
    assert list_resp.status_code == 200
    assert any(item["id"] == created.id for item in list_resp.data)

    del_resp = api.delete(f"/api/admin/subjects/{created.id}/")
    assert del_resp.status_code == 200
    assert not Subject.objects.filter(id=created.id).exists()

    # Mapel yang masih punya materi tidak boleh terhapus.
    blocked = api.delete(f"/api/admin/subjects/{subject.id}/")
    assert blocked.status_code == 400
    assert Subject.objects.filter(id=subject.id).exists()


def test_non_staff_cannot_manage_subjects(api, student, subject):
    api.force_authenticate(student)
    assert api.get("/api/admin/subjects/").status_code == 403
    create_resp = api.post(
        "/api/admin/subjects/",
        {"level": subject.level_id, "name": "Mapel Baru"},
        format="json",
    )
    assert create_resp.status_code == 403
    assert api.delete(f"/api/admin/subjects/{subject.id}/").status_code == 403


def test_admin_questions_filter_by_level_kelas_and_status(api, staff):
    sd_level = EducationLevel.objects.create(code="SD", name="SD", order=1)
    smp_level = EducationLevel.objects.create(code="SMP", name="SMP", order=2)
    sd_subject = Subject.objects.create(level=sd_level, name="IPA", slug="ipa-sd")
    smp_subject = Subject.objects.create(level=smp_level, name="IPA", slug="ipa-smp")

    opts = [{"key": "A", "text": "Benar"}, {"key": "B", "text": "Salah"}]
    match = Question.objects.create(
        source_id="flt-1",
        level=sd_level,
        subject=sd_subject,
        kelas=4,
        question_text="Soal SD kelas 4 tervalidasi",
        options=opts,
        correct_option="A",
        review_status=Question.ReviewStatus.VALIDATED,
    )
    Question.objects.create(
        source_id="flt-2",
        level=sd_level,
        subject=sd_subject,
        kelas=5,
        question_text="Soal SD kelas 5 tervalidasi",
        options=opts,
        correct_option="A",
        review_status=Question.ReviewStatus.VALIDATED,
    )
    Question.objects.create(
        source_id="flt-3",
        level=smp_level,
        subject=smp_subject,
        kelas=7,
        question_text="Soal SMP kelas 7",
        options=opts,
        correct_option="A",
        review_status=Question.ReviewStatus.VALIDATED,
    )

    api.force_authenticate(staff)
    resp = api.get("/api/admin/questions/?level=SD&kelas=4&review_status=validated")
    assert resp.status_code == 200
    assert [q["id"] for q in resp.data] == [match.id]


def test_admin_export_materials_csv_all_and_by_subject(api, staff, student, subject):
    import csv
    import io

    other_subject = Subject.objects.create(
        level=subject.level,
        name="Bahasa Indonesia",
        slug="smp-bindo",
    )
    Material.objects.create(
        subject=subject,
        title="Ekosistem Darat",
        slug="smp-ipa-ekosistem",
        kelas=7,
        topic="Ekosistem",
        topic_code="SMP-IPA-01",
        summary="Ringkasan ekosistem",
        content="# Ekosistem\n\nParagraf dengan, koma dan \"kutipan\".",
        status=Material.Status.PUBLISHED,
    )
    Material.objects.create(
        subject=other_subject,
        title="Teks Deskripsi",
        slug="smp-bindo-deskripsi",
        kelas=8,
        topic="Teks",
        topic_code="",
        summary="",
        content="# Teks Deskripsi\n\nIsi materi.",
        status=Material.Status.DRAFT,
    )

    # Non-staff ditolak
    api.force_authenticate(student)
    assert api.get("/api/admin/materials/export-csv/").status_code == 403

    # Staff ekspor semua materi
    api.force_authenticate(staff)
    resp_all = api.get("/api/admin/materials/export-csv/")
    assert resp_all.status_code == 200
    assert resp_all.data["count"] == 2
    assert resp_all.data["filename"] == "materi-semua.csv"

    rows_all = list(csv.DictReader(io.StringIO(resp_all.data["csv"])))
    assert len(rows_all) == 2
    by_title = {row["title"]: row for row in rows_all}
    assert by_title["Ekosistem Darat"]["jenjang"] == subject.level.code
    assert by_title["Ekosistem Darat"]["subject"] == subject.name
    assert by_title["Ekosistem Darat"]["kelas"] == "7"
    assert by_title["Ekosistem Darat"]["topic"] == "Ekosistem"
    assert by_title["Ekosistem Darat"]["topic_code"] == "SMP-IPA-01"
    assert by_title["Ekosistem Darat"]["status"] == "published"
    assert by_title["Ekosistem Darat"]["summary"] == "Ringkasan ekosistem"
    assert "koma dan \"kutipan\"" in by_title["Ekosistem Darat"]["content"]
    assert by_title["Teks Deskripsi"]["summary"] == ""
    assert by_title["Teks Deskripsi"]["status"] == "draft"

    # Staff ekspor per mata pelajaran
    resp_subj = api.get(f"/api/admin/materials/export-csv/?subject={other_subject.id}")
    assert resp_subj.status_code == 200
    assert resp_subj.data["count"] == 1
    assert resp_subj.data["filename"] == "materi-smp-bahasa-indonesia.csv"
    rows_subj = list(csv.DictReader(io.StringIO(resp_subj.data["csv"])))
    assert [r["title"] for r in rows_subj] == ["Teks Deskripsi"]

    # Parameter subject tidak valid
    assert api.get("/api/admin/materials/export-csv/?subject=abc").status_code == 400
    assert api.get("/api/admin/materials/export-csv/?subject=999999").status_code == 404


def test_admin_import_materials_csv_template_roundtrip_and_validation(api, staff, student, subject):
    # Non-staff ditolak
    api.force_authenticate(student)
    assert api.get("/api/admin/materials/import/").status_code == 403
    assert api.post("/api/admin/materials/import/", {"csv": "title\n"}, format="json").status_code == 403

    # Template CSV
    api.force_authenticate(staff)
    tmpl_resp = api.get("/api/admin/materials/import/")
    assert tmpl_resp.status_code == 200
    assert "title,jenjang,subject,kelas,topic,topic_code,status,summary,content" in tmpl_resp.data["csv"]

    # Round-trip: ekspor materi lalu impor ulang -> merge/replace, tidak jadi double
    existing_material = Material.objects.create(
        subject=subject,
        title="Energi Terbarukan",
        slug="smp-ipa-energi-terbarukan",
        kelas=7,
        topic="Energi",
        topic_code="SMP-IPA-02",
        summary="Ringkasan energi",
        content="# Energi Terbarukan\n\nContoh isi materi.",
        status=Material.Status.PUBLISHED,
    )
    exported = api.get("/api/admin/materials/export-csv/").data["csv"]

    import_resp = api.post("/api/admin/materials/import/", {"csv": exported}, format="json")
    assert import_resp.status_code == 201
    assert import_resp.data["created"] == 0
    assert import_resp.data["updated"] == 1
    assert import_resp.data["errors"] == []
    assert Material.objects.filter(title="Energi Terbarukan").count() == 1

    # Impor ulang dengan isi diperbarui + baris baru duplikat di dalam CSV yang sama
    merge_csv = (
        "title,jenjang,subject,kelas,topic,topic_code,status,summary,content\n"
        f"Energi Terbarukan,{subject.level.code},{subject.name},7,Energi Baru,SMP-IPA-02,draft,Ringkasan baru,# Isi Baru\n"
        f"Materi Baru,{subject.level.code},{subject.name},7,Topik A,T-A,published,Ringkasan 1,# Konten 1\n"
        f"Materi Baru,{subject.level.code},{subject.name},7,Topik B,T-B,published,Ringkasan 2,# Konten 2\n"
    )
    merge_resp = api.post("/api/admin/materials/import/", {"csv": merge_csv}, format="json")
    assert merge_resp.status_code == 201
    assert merge_resp.data["created"] == 1
    assert merge_resp.data["updated"] == 1
    assert merge_resp.data["errors"] == []

    existing_material.refresh_from_db()
    assert existing_material.slug == "smp-ipa-energi-terbarukan"
    assert existing_material.topic == "Energi Baru"
    assert existing_material.summary == "Ringkasan baru"
    assert existing_material.content == "# Isi Baru"
    assert existing_material.status == Material.Status.DRAFT

    assert Material.objects.filter(title="Materi Baru").count() == 1
    merged_new = Material.objects.get(title="Materi Baru")
    assert merged_new.topic == "Topik B"
    assert merged_new.content == "# Konten 2"

    # Validasi all-or-nothing: jika ada baris invalid, tidak ada yang tersimpan (termasuk mapel baru)
    bad_csv = (
        "title,jenjang,subject,kelas,topic,topic_code,status,summary,content\n"
        f"Valid Satu,{subject.level.code},Seni Budaya,7,Topik,T-1,draft,,# Isi\n"
        f"Invalid Kelas,{subject.level.code},{subject.name},99,Topik,T-2,published,,# Isi\n"
    )
    bad_resp = api.post("/api/admin/materials/import/", {"csv": bad_csv}, format="json")
    assert bad_resp.status_code == 400
    assert bad_resp.data["created"] == 0
    assert bad_resp.data["updated"] == 0
    assert bad_resp.data["subjects_created"] == 0
    assert len(bad_resp.data["errors"]) >= 1
    assert not Material.objects.filter(title="Valid Satu").exists()
    assert not Subject.objects.filter(level=subject.level, name="Seni Budaya").exists()

    # Auto-create mata pelajaran jika belum ada di jenjang tersebut
    auto_subject_csv = (
        "title,jenjang,subject,kelas,topic,topic_code,status,summary,content\n"
        f"Senam Lantai,{subject.level.code},Penjas,7,Olahraga,PJ-01,published,Ringkasan,# Senam\n"
        f"Atletik Dasar,{subject.level.code},penjas,8,Olahraga,PJ-02,published,Ringkasan,# Atletik\n"
    )
    auto_resp = api.post("/api/admin/materials/import/", {"csv": auto_subject_csv}, format="json")
    assert auto_resp.status_code == 201
    assert auto_resp.data["created"] == 2
    assert auto_resp.data["updated"] == 0
    assert auto_resp.data["subjects_created"] == 1
    assert auto_resp.data["errors"] == []
    assert Subject.objects.filter(level=subject.level, name__iexact="Penjas").count() == 1
    assert Material.objects.filter(subject__level=subject.level, subject__name="Penjas").count() == 2
