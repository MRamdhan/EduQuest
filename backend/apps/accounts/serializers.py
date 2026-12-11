from django.contrib.auth import authenticate, get_user_model
from django.contrib.auth.password_validation import validate_password
from rest_framework import serializers

from apps.accounts.models import StudentProfile
from apps.learning.constants import is_valid_kelas, kelas_options
from apps.learning.models import EducationLevel

User = get_user_model()


class EducationLevelChoiceField(serializers.Field):
    """Jenjang yang bisa dikirim sebagai kode (SD/SMP/SMA) atau id angka."""

    default_error_messages = {
        "blank": "Jenjang wajib dipilih.",
        "invalid": "Jenjang harus berupa kode (SD/SMP/SMA) atau id angka.",
        "not_found": "Jenjang '{value}' tidak dikenal.",
    }

    def to_internal_value(self, data):
        if isinstance(data, bool):
            self.fail("invalid")

        level = None
        if isinstance(data, int):
            if not 0 < data < 2**63:
                self.fail("invalid")
            level = EducationLevel.objects.filter(pk=data).first()
        elif isinstance(data, str):
            value = data.strip()
            if not value:
                self.fail("blank")
            if value.isdigit():
                if not value.isascii() or len(value) > 19 or int(value) >= 2**63:
                    self.fail("invalid")
                level = EducationLevel.objects.filter(pk=int(value)).first()
            else:
                level = (
                    EducationLevel.objects.filter(code__iexact=value).first()
                    or EducationLevel.objects.filter(name__iexact=value).first()
                )
        else:
            self.fail("invalid")

        if level is None:
            self.fail("not_found", value=data)
        return level

    def to_representation(self, value):
        if value is None:
            return None
        return {"id": value.pk, "code": value.code, "name": value.name}


class UserSerializer(serializers.ModelSerializer):
    education_level = EducationLevelChoiceField(
        source="student_profile.education_level",
        required=False,
        allow_null=True,
    )
    kelas = serializers.IntegerField(
        source="student_profile.kelas",
        required=False,
        allow_null=True,
        min_value=1,
        max_value=12,
    )

    class Meta:
        model = User
        fields = [
            "id",
            "username",
            "email",
            "first_name",
            "date_joined",
            "education_level",
            "kelas",
            "is_staff",
        ]
        read_only_fields = ["id", "username", "date_joined", "is_staff"]

    def validate(self, attrs):
        profile_data = attrs.get("student_profile", {})
        profile = getattr(self.instance, "student_profile", None)
        current_level = profile.education_level if profile else None
        current_kelas = profile.kelas if profile else None

        level_supplied = "education_level" in profile_data
        kelas_supplied = "kelas" in profile_data
        level = profile_data.get("education_level", current_level)
        kelas = profile_data.get("kelas", current_kelas)

        if level is None:
            if kelas_supplied and kelas is not None:
                raise serializers.ValidationError(
                    {"kelas": "Pilih jenjang sebelum memilih kelas."}
                )
            # Menghapus jenjang otomatis menghapus kelas agar tidak tersisa
            # kombinasi yang tidak valid.
            if level_supplied:
                profile_data["kelas"] = None
                attrs["student_profile"] = profile_data
            return attrs

        if kelas is not None and not is_valid_kelas(level.code, kelas):
            raise serializers.ValidationError(
                {
                    "kelas": (
                        f"Kelas {kelas} tidak sesuai untuk jenjang {level.name}. "
                        f"Pilihan yang tersedia: "
                        f"{', '.join(str(item) for item in kelas_options(level.code))}."
                    )
                }
            )
        return attrs

    def update(self, instance, validated_data):
        profile_data = validated_data.pop("student_profile", None)
        user = super().update(instance, validated_data)

        if profile_data:
            profile, _ = StudentProfile.objects.get_or_create(user=user)
            changed = []
            if "education_level" in profile_data:
                profile.education_level = profile_data["education_level"]
                changed.append("education_level")
            if "kelas" in profile_data:
                profile.kelas = profile_data["kelas"]
                changed.append("kelas")
            if changed:
                profile.save(update_fields=[*changed, "updated_at"])
            # Segarkan cache one-to-one supaya respons PATCH langsung benar.
            user.student_profile = profile
        return user


class RegisterSerializer(serializers.Serializer):
    username = serializers.CharField(max_length=150)
    email = serializers.EmailField(required=False, allow_blank=True)
    first_name = serializers.CharField(max_length=150, required=False, allow_blank=True)
    education_level = EducationLevelChoiceField(
        error_messages={"required": "Jenjang wajib dipilih."}
    )
    kelas = serializers.IntegerField(
        min_value=1,
        max_value=12,
        error_messages={"required": "Kelas wajib dipilih."},
    )
    password = serializers.CharField(write_only=True, trim_whitespace=False)
    password_confirm = serializers.CharField(write_only=True, trim_whitespace=False)

    def validate_username(self, value):
        if User.objects.filter(username__iexact=value).exists():
            raise serializers.ValidationError("Nama pengguna sudah dipakai.")
        return value

    def validate(self, attrs):
        if attrs["password"] != attrs["password_confirm"]:
            raise serializers.ValidationError({"password_confirm": "Konfirmasi kata sandi tidak sama."})
        level = attrs.get("education_level")
        kelas = attrs.get("kelas")
        if level is not None and kelas is not None and not is_valid_kelas(level.code, kelas):
            raise serializers.ValidationError(
                {
                    "kelas": (
                        f"Kelas {kelas} tidak sesuai untuk jenjang {level.name}. "
                        f"Pilihan yang tersedia: "
                        f"{', '.join(str(item) for item in kelas_options(level.code))}."
                    )
                }
            )
        # Validator Django memakai atribut user sementara agar mirip username.
        candidate = User(username=attrs.get("username", ""), email=attrs.get("email", ""))
        validate_password(attrs["password"], user=candidate)
        return attrs

    def create(self, validated_data):
        validated_data.pop("password_confirm")
        password = validated_data.pop("password")
        education_level = validated_data.pop("education_level")
        kelas = validated_data.pop("kelas")
        user = User.objects.create_user(password=password, **validated_data)

        # Profil sudah dibuat oleh signal; isi jenjang dan kelas saat daftar.
        profile, _ = StudentProfile.objects.get_or_create(user=user)
        profile.education_level = education_level
        profile.kelas = kelas
        profile.save(update_fields=["education_level", "kelas", "updated_at"])
        # Segarkan cache one-to-one agar respons registrasi memuat jenjang.
        user.student_profile = profile

        # Progres awal dibuat oleh service (hindari import melingkar di sini).
        from apps.progress.services import get_or_create_progress

        get_or_create_progress(user)
        return user


class LoginSerializer(serializers.Serializer):
    username = serializers.CharField(max_length=150)
    password = serializers.CharField(write_only=True, trim_whitespace=False)

    def validate(self, attrs):
        user = authenticate(
            request=self.context.get("request"),
            username=attrs["username"],
            password=attrs["password"],
        )
        if user is None:
            raise serializers.ValidationError("Nama pengguna atau kata sandi salah.")
        if not user.is_active:
            raise serializers.ValidationError("Akun ini tidak aktif.")
        attrs["user"] = user
        return attrs
