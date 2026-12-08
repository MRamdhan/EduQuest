from django.core.paginator import Paginator
from django.db.models import Count, Q
from django.db.models.deletion import ProtectedError
from django.shortcuts import get_object_or_404
from django.utils import timezone
from django.utils.text import slugify
from rest_framework import serializers, status
from rest_framework.permissions import AllowAny, IsAdminUser
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.learning.admin_dashboard import REASON_LABELS, _activity, summary_counts
from apps.learning.constants import is_valid_kelas
from apps.learning.models import (
    EducationLevel,
    Material,
    Question,
    QuestionReport,
    QuizAttempt,
    Subject,
)
from apps.learning.serializers import (
    AdminMaterialDetailSerializer,
    AdminMaterialListSerializer,
    AdminMaterialSerializer,
    AdminMaterialUpdateSerializer,
    AdminQuestionListSerializer,
    AdminQuestionSerializer,
    AdminQuestionUpdateSerializer,
    AdminSubjectSerializer,
    AnswerQuestionSerializer,
    EducationLevelSerializer,
    MaterialDetailSerializer,
    MaterialListSerializer,
    QuestionReportSerializer,
    QuizAttemptHistorySerializer,
    StartQuizSerializer,
    SubjectSerializer,
)
from apps.learning.services import quiz_service
from apps.learning.services.material_export import (
    MATERIAL_CSV_COLUMNS,
    export_materials_csv,
)
from apps.learning.services.material_import import (
    import_materials_csv,
    material_csv_template,
)
from apps.learning.services.question_import import (
    CSV_COLUMNS,
    csv_template,
    import_questions_csv,
)
from apps.learning.services.question_ai import MAX_GENERATED_QUESTIONS, generate_questions
from apps.accounts.models import StudentProfile
from apps.progress.models import Rank, UserMaterialProgress
from apps.progress.serializers import UserProgressSerializer
from apps.progress.services import complete_material, subject_lives_map
from eduquest_logic.question_selector import ALLOWED_STATUS


def _page_params(request, *, default_size: int = 10, max_size: int = 100):
    try:
        page_number = int(request.query_params.get("page", 1))
    except (TypeError, ValueError):
        page_number = 1
    try:
        page_size = int(request.query_params.get("page_size", default_size))
    except (TypeError, ValueError):
        page_size = default_size
    page_size = max(1, min(page_size, max_size))
    return max(1, page_number), page_size


def _pagination_payload(paginator, page, page_size: int, results) -> dict:
    return {
        "count": paginator.count,
        "page": page.number,
        "page_size": page_size,
        "total_pages": paginator.num_pages,
        "next": page.next_page_number() if page.has_next() else None,
        "previous": page.previous_page_number() if page.has_previous() else None,
        "results": results,
    }


def _paginated_serializer(
    request,
    queryset,
    serializer_class,
    *,
    default_size: int = 10,
    max_size: int = 100,
    context=None,
):
    page_number, page_size = _page_params(
        request, default_size=default_size, max_size=max_size
    )
    paginator = Paginator(queryset, page_size)
    page = paginator.get_page(page_number)
    results = serializer_class(
        page.object_list,
        many=True,
        context=context or {},
    ).data
    return Response(_pagination_payload(paginator, page, page_size, results))


def _admin_material_queryset():
    """Materi admin dengan hitungan soal siap kuis teranotasi."""
    return Material.objects.select_related("subject__level").annotate(
        quiz_question_count=Count(
            "questions",
            filter=Q(
                questions__is_active=True,
                questions__review_status__in=ALLOWED_STATUS,
            ),
            distinct=True,
        )
    )


def _grouped_material_payload(request, materials) -> dict:
    """Kelompokkan materi per mata pelajaran, lalu paginate per mapel.

    Jumlah materi di tiap mapel hanya menghitung status terbit (published),
    sesuai endpoint publik. Status draf dan arsip tetap dicatat untuk
    kebutuhan manajemen staf.
    """
    page_number, page_size = _page_params(request, default_size=5, max_size=50)

    subject_param = request.query_params.get("subject")
    search_param = (request.query_params.get("search") or "").strip()

    subjects_qs = Subject.objects.select_related("level").order_by(
        "level__order", "name", "id"
    )
    if subject_param and subject_param.isdigit():
        subjects_qs = subjects_qs.filter(id=int(subject_param))
    if search_param:
        matching_subject_ids = materials.values_list("subject_id", flat=True).distinct()
        subjects_qs = subjects_qs.filter(
            Q(name__icontains=search_param) | Q(id__in=matching_subject_ids)
        )

    materials_by_subject: dict[int, list] = {}
    for material in materials.order_by("order", "title", "id"):
        materials_by_subject.setdefault(material.subject_id, []).append(material)

    all_groups = []
    for subject in subjects_qs:
        sub_materials = materials_by_subject.get(subject.id, [])
        published_count = sum(
            1 for m in sub_materials if m.status == Material.Status.PUBLISHED
        )
        draft_count = sum(
            1 for m in sub_materials if m.status == Material.Status.DRAFT
        )
        archived_count = sum(
            1 for m in sub_materials if m.status == Material.Status.ARCHIVED
        )

        all_groups.append(
            {
                "subject_id": subject.id,
                "subject": subject.name,
                "subject_icon": subject.icon or "📚",
                "level": subject.level.code,
                "level_name": subject.level.name,
                "material_count": published_count,  # Hanya materi terbit sesuai endpoint publik
                "published_count": published_count,
                "draft_count": draft_count,
                "archived_count": archived_count,
                "total_count": len(sub_materials),
                "materials_raw": sub_materials,
            }
        )

    paginator = Paginator(all_groups, page_size)
    page = paginator.get_page(page_number)
    results = []
    for group in page.object_list:
        serialized = AdminMaterialListSerializer(
            group["materials_raw"], many=True
        ).data
        item = {k: v for k, v in group.items() if k != "materials_raw"}
        item["materials"] = serialized
        results.append(item)

    return _pagination_payload(paginator, page, page_size, results)


def _questions_for_material(questions, material: Material):
    """Batasi daftar soal ke materi, dengan cadangan untuk data lama."""
    filters = Q(material=material)
    if material.topic_code:
        filters |= Q(
            material__isnull=True,
            subject_id=material.subject_id,
            topic_code=material.topic_code,
        )
    else:
        legacy = Q(
            material__isnull=True,
            subject_id=material.subject_id,
            topic_code="",
        )
        if material.kelas is not None:
            legacy &= Q(kelas=material.kelas)
        if material.topic:
            legacy &= Q(topic__iexact=material.topic)
        filters |= legacy
    return questions.filter(filters).distinct()


class EducationLevelListView(APIView):
    # Publik: halaman daftar akun butuh pilihan jenjang sebelum login.
    authentication_classes = []
    permission_classes = [AllowAny]

    def get(self, request):
        levels = EducationLevel.objects.annotate(
            subject_count=Count("subjects", distinct=True)
        ).order_by("order", "code")
        return Response(EducationLevelSerializer(levels, many=True).data)


class SubjectListView(APIView):
    def get(self, request):
        level = request.query_params.get("level")
        kelas = request.query_params.get("kelas")
        kelas_value = None
        if kelas:
            if not kelas.isdigit() or not 1 <= int(kelas) <= 12:
                return Response(
                    {"detail": "Parameter kelas harus berupa angka 1-12."},
                    status=status.HTTP_400_BAD_REQUEST,
                )
            kelas_value = int(kelas)
            if level and level.isalpha() and not is_valid_kelas(level, kelas_value):
                return Response(
                    {"detail": f"Kelas {kelas_value} tidak sesuai untuk jenjang {level}."},
                    status=status.HTTP_400_BAD_REQUEST,
                )

        material_filter = Q(materials__status=Material.Status.PUBLISHED)
        if kelas_value is not None:
            material_filter &= Q(materials__kelas=kelas_value)

        subjects = (
            Subject.objects.select_related("level")
            .annotate(
                material_count=Count(
                    "materials",
                    filter=material_filter,
                    distinct=True,
                )
            )
            .order_by("level__order", "name")
        )
        if level:
            subjects = subjects.filter(
                Q(level__code__iexact=level) | Q(level_id=level if level.isdigit() else None)
            )
        if kelas_value is not None:
            # Sembunyikan mapel yang tidak punya materi untuk kelas tersebut.
            subjects = subjects.filter(material_count__gt=0)
        subject_list = list(subjects)
        return Response(
            SubjectSerializer(
                subject_list,
                many=True,
                context={"lives_map": subject_lives_map(request.user, subject_list)},
            ).data
        )


def _completed_ids(user) -> set[int]:
    return set(
        UserMaterialProgress.objects.filter(
            user=user,
            status=UserMaterialProgress.Status.COMPLETED,
        ).values_list("material_id", flat=True)
    )


class MaterialListView(APIView):
    def get(self, request):
        materials = Material.objects.filter(
            status=Material.Status.PUBLISHED
        ).select_related("subject__level")

        level = request.query_params.get("level")
        if level:
            materials = materials.filter(subject__level__code__iexact=level)

        kelas = request.query_params.get("kelas")
        if kelas:
            if not kelas.isdigit() or not 1 <= int(kelas) <= 12:
                return Response(
                    {"detail": "Parameter kelas harus berupa angka 1-12."},
                    status=status.HTTP_400_BAD_REQUEST,
                )
            kelas_value = int(kelas)
            if level and not is_valid_kelas(level, kelas_value):
                return Response(
                    {"detail": f"Kelas {kelas_value} tidak sesuai untuk jenjang {level}."},
                    status=status.HTTP_400_BAD_REQUEST,
                )
            materials = materials.filter(kelas=kelas_value)

        subject = request.query_params.get("subject")
        if subject:
            if not subject.isdigit():
                return Response(
                    {"detail": "Parameter subject harus berupa ID."},
                    status=status.HTTP_400_BAD_REQUEST,
                )
            materials = materials.filter(subject_id=int(subject))

        search = request.query_params.get("search")
        if search:
            materials = materials.filter(
                Q(title__icontains=search)
                | Q(topic__icontains=search)
                | Q(summary__icontains=search)
            )

        serializer = MaterialListSerializer(
            materials,
            many=True,
            context={"completed_ids": _completed_ids(request.user)},
        )
        return Response(serializer.data)


class MaterialDetailView(APIView):
    def get(self, request, pk: int):
        material = get_object_or_404(
            Material.objects.select_related("subject__level").prefetch_related(
                "prerequisites__subject__level"
            ),
            pk=pk,
            status=Material.Status.PUBLISHED,
        )
        serializer = MaterialDetailSerializer(
            material,
            context={
                "completed_ids": _completed_ids(request.user),
                "subject_lives": subject_lives_map(
                    request.user,
                    [material.subject],
                ).get(material.subject_id),
            },
        )
        return Response(serializer.data)


class MaterialCompleteView(APIView):
    def post(self, request, pk: int):
        material = get_object_or_404(
            Material,
            pk=pk,
            status=Material.Status.PUBLISHED,
        )
        result = complete_material(request.user, material)
        return Response(
            {
                "already_completed": result["already_completed"],
                "xp_gained": result["xp_gained"],
                "progress": UserProgressSerializer(result["progress"]).data,
            }
        )


class StartQuizView(APIView):
    def post(self, request):
        serializer = StartQuizSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        material = get_object_or_404(
            Material.objects.select_related("subject__level"),
            pk=serializer.validated_data["material_id"],
            status=Material.Status.PUBLISHED,
        )
        result = quiz_service.start_quiz(
            request.user,
            material,
            requested_difficulty=serializer.validated_data.get("difficulty"),
        )
        return Response(result, status=status.HTTP_201_CREATED)


class QuizAttemptDetailView(APIView):
    def get(self, request, pk: int):
        return Response(quiz_service.attempt_payload(request.user, pk))


class AnswerQuestionView(APIView):
    def post(self, request, pk: int):
        serializer = AnswerQuestionSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        result = quiz_service.answer_question(
            request.user,
            pk,
            serializer.validated_data["question_id"],
            serializer.validated_data["option"],
        )
        return Response(result)


class QuizHistoryView(APIView):
    def get(self, request):
        attempts = (
            QuizAttempt.objects.filter(user=request.user)
            .select_related("material")
            .order_by("-started_at")[:20]
        )
        return Response(QuizAttemptHistorySerializer(attempts, many=True).data)


class AdminMaterialView(APIView):
    """Daftar dan pembuatan materi untuk admin konten (staff)."""

    permission_classes = [IsAdminUser]

    def get(self, request):
        materials = _admin_material_queryset().order_by("-updated_at")
        search = request.query_params.get("search")
        if search:
            materials = materials.filter(
                Q(title__icontains=search)
                | Q(topic__icontains=search)
                | Q(topic_code__icontains=search)
            )
        subject = request.query_params.get("subject")
        if subject and subject.isdigit():
            materials = materials.filter(subject_id=int(subject))

        if request.query_params.get("grouped") in ("1", "true", "yes"):
            return Response(_grouped_material_payload(request, materials))
        if "page" in request.query_params:
            return _paginated_serializer(
                request,
                materials,
                AdminMaterialListSerializer,
                default_size=12,
                max_size=200,
            )
        return Response(AdminMaterialListSerializer(materials[:200], many=True).data)

    def post(self, request):
        serializer = AdminMaterialSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        material = serializer.save()
        return Response(
            AdminMaterialListSerializer(material).data,
            status=status.HTTP_201_CREATED,
        )


class AdminMaterialDetailView(APIView):
    """Detail, edit, dan hapus materi dari panel admin."""

    permission_classes = [IsAdminUser]

    def get(self, request, pk: int):
        material = get_object_or_404(_admin_material_queryset(), pk=pk)
        return Response(AdminMaterialDetailSerializer(material).data)

    def patch(self, request, pk: int):
        material = get_object_or_404(
            Material.objects.select_related("subject__level"),
            pk=pk,
        )
        serializer = AdminMaterialUpdateSerializer(
            material,
            data=request.data,
            partial=True,
        )
        serializer.is_valid(raise_exception=True)
        material = serializer.save()
        return Response(AdminMaterialListSerializer(material).data)

    def delete(self, request, pk: int):
        material = get_object_or_404(Material, pk=pk)
        title = material.title
        try:
            material.delete()
        except ProtectedError:
            return Response(
                {
                    "detail": (
                        "Materi tidak dapat dihapus karena masih menjadi prasyarat "
                        "atau dilindungi oleh relasi lain."
                    )
                },
                status=status.HTTP_400_BAD_REQUEST,
            )
        return Response({"deleted": True, "id": pk, "title": title})


class AdminMaterialExportCsvView(APIView):
    """Ekspor semua materi atau materi per mata pelajaran ke format CSV."""

    permission_classes = [IsAdminUser]

    def get(self, request):
        materials = Material.objects.select_related("subject__level").order_by(
            "subject__level__order",
            "subject__name",
            "kelas",
            "order",
            "title",
        )
        subject_param = request.query_params.get("subject")
        filename = "materi-semua.csv"
        if subject_param not in (None, ""):
            if not str(subject_param).isdigit():
                return Response(
                    {"detail": "Mata pelajaran tidak valid."},
                    status=status.HTTP_400_BAD_REQUEST,
                )
            subject_obj = get_object_or_404(
                Subject.objects.select_related("level"),
                pk=int(subject_param),
            )
            materials = materials.filter(subject_id=subject_obj.pk)
            subject_slug = slugify(f"{subject_obj.level.code}-{subject_obj.name}") or str(
                subject_obj.pk
            )
            filename = f"materi-{subject_slug}.csv"

        csv_text, count = export_materials_csv(materials)
        return Response(
            {
                "csv": csv_text,
                "columns": MATERIAL_CSV_COLUMNS,
                "count": count,
                "filename": filename,
            }
        )


class AdminMaterialImportView(APIView):
    """Template dan impor massal materi pembelajaran dari file CSV."""

    permission_classes = [IsAdminUser]

    def get(self, request):
        return Response(
            {
                "csv": material_csv_template(),
                "columns": MATERIAL_CSV_COLUMNS,
            }
        )

    def post(self, request):
        csv_text = request.data.get("csv") or ""
        if not csv_text.strip():
            return Response(
                {"detail": "Isi CSV masih kosong."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        result = import_materials_csv(csv_text.encode("utf-8"))
        return Response(
            {
                "created": result.created,
                "updated": result.updated,
                "subjects_created": result.subjects_created,
                "errors": result.errors,
            },
            status=status.HTTP_201_CREATED if result.ok else status.HTTP_400_BAD_REQUEST,
        )


class AdminSubjectView(APIView):
    """Daftar dan pembuatan mata pelajaran untuk admin konten (staff)."""

    permission_classes = [IsAdminUser]

    def get(self, request):
        subjects = Subject.objects.select_related("level").order_by(
            "level__order", "name"
        )
        level = request.query_params.get("level")
        if level:
            subjects = subjects.filter(
                Q(level__code__iexact=level)
                | Q(level_id=level if level.isdigit() else None)
            )
        search = request.query_params.get("search")
        if search:
            subjects = subjects.filter(name__icontains=search)
        return Response(AdminSubjectSerializer(subjects, many=True).data)

    def post(self, request):
        serializer = AdminSubjectSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        subject = serializer.save()
        return Response(
            AdminSubjectSerializer(subject).data,
            status=status.HTTP_201_CREATED,
        )


class AdminSubjectDetailView(APIView):
    """Edit dan hapus mata pelajaran dari panel admin."""

    permission_classes = [IsAdminUser]

    def patch(self, request, pk: int):
        subject = get_object_or_404(
            Subject.objects.select_related("level"), pk=pk
        )
        serializer = AdminSubjectSerializer(
            subject, data=request.data, partial=True
        )
        serializer.is_valid(raise_exception=True)
        subject = serializer.save()
        return Response(AdminSubjectSerializer(subject).data)

    def delete(self, request, pk: int):
        subject = get_object_or_404(Subject, pk=pk)
        name = subject.name
        try:
            subject.delete()
        except ProtectedError:
            return Response(
                {
                    "detail": (
                        "Mapel tidak dapat dihapus karena masih punya materi "
                        "atau soal. Hapus atau pindahkan isinya dulu."
                    )
                },
                status=status.HTTP_400_BAD_REQUEST,
            )
        return Response({"deleted": True, "id": pk, "name": name})


class AdminQuestionView(APIView):
    """Daftar dan pembuatan soal untuk admin konten (staff)."""

    permission_classes = [IsAdminUser]

    def get(self, request):
        questions = Question.objects.select_related(
            "subject__level", "material"
        ).order_by("-id")
        material_id = request.query_params.get("material")
        if material_id and material_id.isdigit():
            material = Material.objects.filter(pk=int(material_id)).first()
            if material is not None:
                questions = _questions_for_material(questions, material)

        # Filter berdasarkan jenjang (level code) dan kelas.
        level = request.query_params.get("level")
        if level:
            questions = questions.filter(subject__level__code__iexact=level)
        kelas = request.query_params.get("kelas")
        if kelas and kelas.isdigit() and 1 <= int(kelas) <= 12:
            questions = questions.filter(kelas=int(kelas))

        # Filter berdasarkan status review.
        review_status = request.query_params.get("review_status")
        if review_status and review_status in dict(Question.ReviewStatus.choices):
            questions = questions.filter(review_status=review_status)

        if "page" in request.query_params:
            return _paginated_serializer(
                request,
                questions,
                AdminQuestionListSerializer,
                default_size=10,
                max_size=100,
            )
        return Response(AdminQuestionListSerializer(questions[:100], many=True).data)

    def post(self, request):
        serializer = AdminQuestionSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        question = serializer.save()
        return Response(
            AdminQuestionListSerializer(question).data,
            status=status.HTTP_201_CREATED,
        )

    def patch(self, request):
        serializer = AdminQuestionBulkActionSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        question_ids = serializer.validated_data["ids"]
        if Question.objects.filter(pk__in=question_ids).count() != len(set(question_ids)):
            return Response(
                {"detail": "Satu atau lebih soal tidak ditemukan."},
                status=status.HTTP_404_NOT_FOUND,
            )
        updated = Question.objects.filter(pk__in=question_ids).update(
            review_status=serializer.validated_data["review_status"]
        )
        return Response({"updated": updated})


class AdminQuestionDetailView(APIView):
    """Detail, edit, dan hapus satu soal dari panel admin."""

    permission_classes = [IsAdminUser]

    def get(self, request, pk: int):
        question = get_object_or_404(
            Question.objects.select_related("subject__level", "material"),
            pk=pk,
        )
        return Response(AdminQuestionListSerializer(question).data)

    def patch(self, request, pk: int):
        question = get_object_or_404(
            Question.objects.select_related("subject__level", "material"),
            pk=pk,
        )
        serializer = AdminQuestionUpdateSerializer(
            question,
            data=request.data,
            partial=True,
        )
        serializer.is_valid(raise_exception=True)
        question = serializer.save()
        return Response(AdminQuestionListSerializer(question).data)

    def delete(self, request, pk: int):
        question = get_object_or_404(Question, pk=pk)
        try:
            question.delete()
        except ProtectedError:
            return Response(
                {
                    "detail": (
                        "Soal sudah dipakai di riwayat kuis sehingga tidak dapat "
                        "dihapus. Nonaktifkan soal lewat tombol Edit."
                    )
                },
                status=status.HTTP_400_BAD_REQUEST,
            )
        return Response({"deleted": True, "id": pk})


class AdminQuestionBulkActionSerializer(serializers.Serializer):
    ids = serializers.ListField(
        child=serializers.IntegerField(min_value=1),
        min_length=1,
        max_length=100,
    )
    review_status = serializers.ChoiceField(
        choices=[
            Question.ReviewStatus.REVIEWED,
            Question.ReviewStatus.PUBLISHED,
            Question.ReviewStatus.REJECTED,
        ]
    )


class AdminDashboardView(APIView):
    permission_classes = [IsAdminUser]

    def get(self, request):
        reports = QuestionReport.objects.select_related("question", "user")[:6]
        recent_reports = [
            {
                "id": report.pk,
                "question": report.question.question_text[:120],
                "user": report.user.get_username(),
                "reason": REASON_LABELS.get(report.reason, report.reason),
                "status": report.status,
                "status_label": report.get_status_display(),
                "created_at": report.created_at,
            }
            for report in reports
        ]
        return Response(
            {
                "stats": summary_counts(),
                "activity": _activity(6),
                "recent_reports": recent_reports,
            }
        )


class AdminQuestionGenerateSerializer(serializers.Serializer):
    material = serializers.PrimaryKeyRelatedField(
        queryset=Material.objects.select_related("subject__level"),
    )
    count = serializers.IntegerField(
        min_value=1, max_value=MAX_GENERATED_QUESTIONS, default=5
    )
    difficulty = serializers.IntegerField(
        min_value=1, max_value=3, required=False, allow_null=True
    )
    api_key = serializers.CharField(
        required=False, allow_blank=True, max_length=512, trim_whitespace=True
    )


class AdminQuestionGenerateView(APIView):
    permission_classes = [IsAdminUser]

    def post(self, request):
        serializer = AdminQuestionGenerateSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        result = generate_questions(**serializer.validated_data)
        response_data = {"created": result.created, "errors": result.errors}
        response_status = status.HTTP_201_CREATED if result.created else status.HTTP_400_BAD_REQUEST
        return Response(response_data, status=response_status)


class AdminQuestionReportView(APIView):
    permission_classes = [IsAdminUser]
    allowed_statuses = {
        QuestionReport.Status.REVIEWED,
        QuestionReport.Status.RESOLVED,
    }

    def _serialize(self, reports):
        return [
            {
                "id": report.pk,
                "question": report.question.question_text,
                "user": report.user.get_username(),
                "reason": REASON_LABELS.get(report.reason, report.reason),
                "note": report.note,
                "status": report.status,
                "status_label": report.get_status_display(),
                "created_at": report.created_at,
            }
            for report in reports
        ]

    def get(self, request):
        reports = QuestionReport.objects.select_related(
            "question", "user"
        ).order_by("-created_at")
        if "page" in request.query_params:
            page_number, page_size = _page_params(
                request, default_size=10, max_size=100
            )
            paginator = Paginator(reports, page_size)
            page = paginator.get_page(page_number)
            return Response(
                _pagination_payload(
                    paginator,
                    page,
                    page_size,
                    self._serialize(page.object_list),
                )
            )
        return Response(self._serialize(reports[:100]))

    def patch(self, request, pk: int):
        report = get_object_or_404(QuestionReport, pk=pk)
        next_status = request.data.get("status")
        if next_status not in self.allowed_statuses:
            return Response(
                {"status": "Pilih status ditinjau atau selesai."},
                status=status.HTTP_400_BAD_REQUEST,
            )
        report.status = next_status
        report.save(update_fields=["status"])
        return Response(
            {
                "id": report.pk,
                "status": report.status,
                "status_label": report.get_status_display(),
            }
        )


class AdminStudentListView(APIView):
    permission_classes = [IsAdminUser]

    def _serialize(self, profiles, ranks):
        students = []
        for profile in profiles:
            progress = getattr(profile.user, "progress", None)
            xp = progress.xp if progress else 0
            rank = next(
                (item for item in reversed(ranks) if item.min_xp <= xp),
                ranks[0] if ranks else None,
            )
            students.append(
                {
                    "id": profile.pk,
                    "username": profile.user.get_username(),
                    "name": profile.user.get_full_name() or profile.user.get_username(),
                    "level": profile.education_level.code if profile.education_level else "",
                    "kelas": profile.kelas,
                    "xp": xp,
                    "rank": rank.name if rank else "-",
                }
            )
        return students

    def get(self, request):
        profiles = (
            StudentProfile.objects.filter(user__is_staff=False)
            .select_related("user", "education_level", "user__progress")
            .order_by("user__username")
        )
        ranks = list(Rank.objects.filter(is_active=True).order_by("min_xp", "order"))
        if "page" in request.query_params:
            page_number, page_size = _page_params(
                request, default_size=10, max_size=100
            )
            paginator = Paginator(profiles, page_size)
            page = paginator.get_page(page_number)
            return Response(
                _pagination_payload(
                    paginator,
                    page,
                    page_size,
                    self._serialize(page.object_list, ranks),
                )
            )
        return Response(self._serialize(profiles[:100], ranks))


class AdminQuizHistoryView(APIView):
    permission_classes = [IsAdminUser]

    def _serialize(self, attempts, now):
        return [
            {
                "id": attempt.pk,
                "user": attempt.user.get_username(),
                "material": attempt.material.title if attempt.material else "-",
                "status": attempt.status,
                "status_label": attempt.get_status_display(),
                "correct_count": attempt.correct_count,
                "total_questions": attempt.total_questions,
                "percent": attempt.percent,
                "started_at": attempt.started_at,
                "duration_seconds": int(
                    ((attempt.submitted_at or now) - attempt.started_at).total_seconds()
                ),
            }
            for attempt in attempts
        ]

    def get(self, request):
        now = timezone.now()
        attempts = (
            QuizAttempt.objects.select_related("user", "material")
            .order_by("-started_at")
        )
        if "page" in request.query_params:
            page_number, page_size = _page_params(
                request, default_size=10, max_size=100
            )
            paginator = Paginator(attempts, page_size)
            page = paginator.get_page(page_number)
            return Response(
                _pagination_payload(
                    paginator,
                    page,
                    page_size,
                    self._serialize(page.object_list, now),
                )
            )
        return Response(self._serialize(attempts[:100], now))


class AdminQuestionImportView(APIView):
    """Template dan impor CSV soal; bisa dikunci ke satu materi."""

    permission_classes = [IsAdminUser]
    import_statuses = {
        Question.ReviewStatus.REVIEWED,
        Question.ReviewStatus.VALIDATED,
        Question.ReviewStatus.IMPORTED,
    }

    def _material(self, raw):
        if raw not in (None, ""):
            if not str(raw).isdigit():
                raise ValueError("Materi tidak valid.")
            return get_object_or_404(Material, pk=int(raw))
        return None

    def get(self, request):
        try:
            material = self._material(request.query_params.get("material"))
        except ValueError as exc:
            return Response({"detail": str(exc)}, status=status.HTTP_400_BAD_REQUEST)
        return Response({"csv": csv_template(material=material), "columns": CSV_COLUMNS})

    def post(self, request):
        try:
            material = self._material(request.data.get("material"))
        except ValueError as exc:
            return Response({"detail": str(exc)}, status=status.HTTP_400_BAD_REQUEST)

        csv_text = request.data.get("csv") or ""
        if not csv_text.strip():
            return Response(
                {"detail": "Isi CSV masih kosong."},
                status=status.HTTP_400_BAD_REQUEST,
            )
        review_status = request.data.get("review_status")
        if review_status not in self.import_statuses:
            review_status = Question.ReviewStatus.REVIEWED

        result = import_questions_csv(
            csv_text.encode("utf-8"),
            default_status=review_status,
            material=material,
        )
        return Response(
            {"created": result.created, "errors": result.errors},
            status=status.HTTP_201_CREATED if result.ok else status.HTTP_400_BAD_REQUEST,
        )


class QuestionReportView(APIView):
    def post(self, request, pk: int):
        question = get_object_or_404(Question, pk=pk, is_active=True)
        serializer = QuestionReportSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        report = QuestionReport.objects.create(
            question=question,
            user=request.user,
            reason=serializer.validated_data["reason"],
            note=serializer.validated_data.get("note", ""),
        )
        return Response(
            {"id": report.pk, "status": report.status, "question_id": question.pk},
            status=status.HTTP_201_CREATED,
        )
