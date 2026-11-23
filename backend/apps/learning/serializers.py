import uuid

from django.core.exceptions import ValidationError as DjangoValidationError
from django.utils.text import slugify
from rest_framework import serializers

from apps.learning.constants import kelas_options
from apps.learning.management.commands.import_materials import parse_material_text
from apps.learning.models import EducationLevel, Material, Question, Subject
from apps.learning.services.question_import import OPTION_KEYS, build_options, new_source_id


class EducationLevelSerializer(serializers.ModelSerializer):
    subject_count = serializers.IntegerField(read_only=True, default=0)
    kelas_options = serializers.SerializerMethodField()

    class Meta:
        model = EducationLevel
        fields = ["id", "code", "name", "order", "subject_count", "kelas_options"]

    def get_kelas_options(self, obj) -> list[int]:
        return kelas_options(obj.code)


class SubjectSerializer(serializers.ModelSerializer):
    level = serializers.CharField(source="level.code", read_only=True)
    level_name = serializers.CharField(source="level.name", read_only=True)
    material_count = serializers.IntegerField(read_only=True, default=0)
    lives = serializers.SerializerMethodField()
    max_lives = serializers.SerializerMethodField()
    next_life_at = serializers.SerializerMethodField()
    seconds_to_next_life = serializers.SerializerMethodField()

    class Meta:
        model = Subject
        fields = [
            "id",
            "name",
            "slug",
            "icon",
            "level",
            "level_name",
            "material_count",
            "lives",
            "max_lives",
            "next_life_at",
            "seconds_to_next_life",
        ]

    def _life(self, obj) -> dict:
        return self.context.get("lives_map", {}).get(obj.pk, {})

    def get_lives(self, obj) -> int:
        return self._life(obj).get("lives", 3)

    def get_max_lives(self, obj) -> int:
        return self._life(obj).get("max_lives", 3)

    def get_next_life_at(self, obj):
        return self._life(obj).get("next_life_at")

    def get_seconds_to_next_life(self, obj):
        return self._life(obj).get("seconds_to_next_life")


class MaterialListSerializer(serializers.ModelSerializer):
    subject = serializers.CharField(source="subject.name", read_only=True)
    subject_id = serializers.IntegerField(read_only=True)
    level = serializers.CharField(source="subject.level.code", read_only=True)
    kelas_label = serializers.CharField(read_only=True)
    is_completed = serializers.SerializerMethodField()

    class Meta:
        model = Material
        fields = [
            "id",
            "title",
            "slug",
            "topic",
            "summary",
            "subject",
            "subject_id",
            "level",
            "kelas",
            "kelas_label",
            "estimated_minutes",
            "is_completed",
        ]

    def get_is_completed(self, obj) -> bool:
        completed_ids = self.context.get("completed_ids", set())
        return obj.pk in completed_ids


class MaterialPrerequisiteSerializer(serializers.ModelSerializer):
    subject = serializers.CharField(source="subject.name", read_only=True)
    level = serializers.CharField(source="subject.level.code", read_only=True)

    class Meta:
        model = Material
        fields = ["id", "title", "topic", "subject", "level"]


class MaterialDetailSerializer(MaterialListSerializer):
    content_html = serializers.CharField(read_only=True)
    prerequisites = MaterialPrerequisiteSerializer(many=True, read_only=True)
    status = serializers.CharField(read_only=True)
    source = serializers.CharField(read_only=True)
    updated_at = serializers.DateTimeField(read_only=True)
    subject_lives = serializers.SerializerMethodField()

    class Meta(MaterialListSerializer.Meta):
        fields = MaterialListSerializer.Meta.fields + [
            "content_html",
            "prerequisites",
            "status",
            "source",
            "updated_at",
            "subject_lives",
        ]

    def get_subject_lives(self, obj):
        return self.context.get("subject_lives")


class StartQuizSerializer(serializers.Serializer):
    material_id = serializers.IntegerField()
    difficulty = serializers.IntegerField(min_value=1, max_value=3, required=False, allow_null=True)


class AnswerQuestionSerializer(serializers.Serializer):
    question_id = serializers.IntegerField()
    option = serializers.CharField(max_length=4, trim_whitespace=True)


class QuestionReportSerializer(serializers.Serializer):
    reason = serializers.ChoiceField(
        choices=[
            ("wrong_key", "Kunci jawaban diduga salah"),
            ("unclear", "Soal atau opsi tidak jelas"),
            ("typo", "Salah ketik"),
            ("off_topic", "Tidak sesuai materi"),
            ("other", "Lainnya"),
        ],
        default="other",
    )
    note = serializers.CharField(max_length=2000, required=False, allow_blank=True)


class AdminMaterialListSerializer(serializers.ModelSerializer):
    subject = serializers.CharField(source="subject.name", read_only=True)
    subject_id = serializers.IntegerField(read_only=True)
    level = serializers.CharField(source="subject.level.code", read_only=True)
    question_count = serializers.SerializerMethodField()

    class Meta:
        model = Material
        fields = [
            "id",
            "title",
            "subject",
            "subject_id",
            "level",
            "kelas",
            "topic",
            "topic_code",
            "status",
            "question_count",
        ]

    def get_question_count(self, obj) -> int:
        if not obj.topic_code:
            return 0
        return Question.objects.filter(
            subject_id=obj.subject_id,
            topic_code=obj.topic_code,
            is_active=True,
            review_status__in=["validated", "reviewed", "published"],
        ).count()


class AdminMaterialSerializer(serializers.ModelSerializer):
    """Buat materi dari frontend admin; `markdown` memakai format content/materi."""

    markdown = serializers.CharField(write_only=True, required=False, allow_blank=True)

    class Meta:
        model = Material
        fields = [
            "id",
            "subject",
            "title",
            "kelas",
            "topic",
            "topic_code",
            "summary",
            "content",
            "source",
            "estimated_minutes",
            "status",
            "markdown",
        ]
        read_only_fields = ["id"]
        extra_kwargs = {
            "title": {"required": False},
            "content": {"required": False},
        }

    def validate(self, attrs):
        parsed = {}
        markdown = (attrs.pop("markdown", "") or "").strip()
        if markdown:
            parsed = parse_material_text(markdown, "materi")

        for key in ("title", "kelas", "topic", "topic_code", "summary", "source"):
            if not attrs.get(key) and parsed.get(key):
                attrs[key] = parsed[key]
        if parsed.get("content"):
            attrs["content"] = parsed["content"]
        if parsed and attrs.get("estimated_minutes") in (None, 10):
            attrs["estimated_minutes"] = parsed["estimated_minutes"]

        if not attrs.get("title"):
            raise serializers.ValidationError(
                {"title": "Judul wajib diisi (atau unggah file Markdown berjudul '# ...')."}
            )
        if not attrs.get("content"):
            raise serializers.ValidationError(
                {"content": "Isi materi wajib diisi (atau unggah file Markdown)."}
            )
        return attrs

    def create(self, validated_data):
        subject = validated_data["subject"]
        base = slugify(
            f"{subject.level.code}-{subject.name}-{validated_data['title']}"
        )[:200] or f"materi-{uuid.uuid4().hex[:6]}"
        slug, number = base, 2
        while Material.objects.filter(slug=slug).exists():
            slug = f"{base[:190]}-{number}"
            number += 1

        material = Material(**validated_data, slug=slug)
        try:
            material.full_clean()
        except DjangoValidationError as exc:
            raise serializers.ValidationError(exc.message_dict) from exc
        material.save()
        return material


class AdminQuestionSerializer(serializers.Serializer):
    """Buat satu soal pilihan ganda; konteks bisa diambil dari materi."""

    material = serializers.PrimaryKeyRelatedField(
        queryset=Material.objects.select_related("subject__level"),
        required=False,
        allow_null=True,
    )
    subject = serializers.PrimaryKeyRelatedField(
        queryset=Subject.objects.select_related("level"),
        required=False,
        allow_null=True,
    )
    kelas = serializers.IntegerField(required=False, allow_null=True, min_value=1, max_value=12)
    topic = serializers.CharField(required=False, allow_blank=True, max_length=160)
    topic_code = serializers.CharField(required=False, allow_blank=True, max_length=40)
    difficulty = serializers.IntegerField(required=False, allow_null=True, min_value=1, max_value=3)
    question_text = serializers.CharField()
    option_a = serializers.CharField(required=False, allow_blank=True)
    option_b = serializers.CharField(required=False, allow_blank=True)
    option_c = serializers.CharField(required=False, allow_blank=True)
    option_d = serializers.CharField(required=False, allow_blank=True)
    option_e = serializers.CharField(required=False, allow_blank=True)
    correct = serializers.CharField(max_length=4)
    explanation = serializers.CharField(required=False, allow_blank=True)
    hint = serializers.CharField(required=False, allow_blank=True)
    review_status = serializers.ChoiceField(
        choices=Question.ReviewStatus.choices,
        required=False,
        default=Question.ReviewStatus.REVIEWED,
    )

    def validate(self, attrs):
        material = attrs.get("material")
        subject = attrs.get("subject") or (material.subject if material else None)
        if subject is None:
            raise serializers.ValidationError(
                {"subject": "Pilih mapel, atau pilih materi sumber soal."}
            )
        attrs["subject"] = subject

        if material:
            for key, value in (
                ("kelas", material.kelas),
                ("topic", material.topic),
                ("topic_code", material.topic_code),
            ):
                if not attrs.get(key) and value:
                    attrs[key] = value

        options = build_options(
            {key: attrs.get(f"option_{key.lower()}") or "" for key in OPTION_KEYS}
        )
        if len(options) < 2:
            raise serializers.ValidationError({"option_b": "Isi minimal dua opsi."})
        correct = (attrs.get("correct") or "").strip().upper()
        if correct not in [option["key"] for option in options]:
            raise serializers.ValidationError(
                {"correct": f"Opsi {correct or '-'} kosong; pilih kunci dari opsi yang terisi."}
            )
        attrs["correct"] = correct
        attrs["options"] = options
        return attrs

    def create(self, validated_data):
        subject = validated_data["subject"]
        question = Question(
            source_id=new_source_id(),
            source_dataset="admin",
            level=subject.level,
            subject=subject,
            kelas=validated_data.get("kelas"),
            topic=validated_data.get("topic", ""),
            topic_code=validated_data.get("topic_code", ""),
            difficulty=validated_data.get("difficulty"),
            difficulty_source="admin" if validated_data.get("difficulty") else "",
            question_text=validated_data["question_text"],
            options=validated_data["options"],
            correct_option=validated_data["correct"],
            explanation=validated_data.get("explanation", ""),
            hint=validated_data.get("hint", ""),
            review_status=validated_data.get(
                "review_status", Question.ReviewStatus.REVIEWED
            ),
        )
        try:
            question.full_clean()
        except DjangoValidationError as exc:
            raise serializers.ValidationError(exc.message_dict) from exc
        question.save()
        return question


class AdminQuestionListSerializer(serializers.ModelSerializer):
    subject = serializers.CharField(source="subject.name", read_only=True)
    level = serializers.CharField(source="subject.level.code", read_only=True)

    class Meta:
        model = Question
        fields = [
            "id",
            "question_text",
            "subject",
            "level",
            "kelas",
            "topic",
            "topic_code",
            "difficulty",
            "review_status",
            "is_active",
        ]


class QuizAttemptHistorySerializer(serializers.Serializer):
    id = serializers.IntegerField()
    material = serializers.SerializerMethodField()
    status = serializers.CharField()
    target_difficulty = serializers.IntegerField()
    total_questions = serializers.IntegerField()
    correct_count = serializers.IntegerField()
    percent = serializers.FloatField()
    xp_gained = serializers.IntegerField()
    submitted_at = serializers.DateTimeField(allow_null=True)
    started_at = serializers.DateTimeField()

    def get_material(self, obj):
        if not obj.material_id:
            return None
        return {"id": obj.material_id, "title": obj.material.title}
