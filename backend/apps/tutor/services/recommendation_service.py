"""Service rekomendasi belajar cerdas untuk profil siswa.

Menganalisis riwayat kuis, materi yang belum tuntas, dan menghasilkan
saran belajar yang memotivasi dari AI Tutor Gemini.
"""

from __future__ import annotations

import hashlib
import logging

from django.conf import settings
from django.core.cache import cache

from apps.tutor.services.safety import safe_data, student_completion

from apps.learning.models import Material
from apps.progress.models import UserMaterialProgress
from apps.tutor.services.provider import NullProvider, get_provider

logger = logging.getLogger(__name__)


def generate_learning_recommendation(user) -> dict:
    """Menghasilkan rekomendasi materi belajar terpersonalisasi untuk siswa."""
    profile = getattr(user, "student_profile", None)
    nama = user.first_name or user.username
    kelas = profile.kelas if profile and profile.kelas else None

    # 1. Analisis topik lemah: kuis dengan skor < 70% atau gugur awal.
    #    Urutkan dari pengumpulan terbaru lalu hanya nilai attempt TERAKHIR
    #    per materi yang dipakai, sehingga skor lama yang sudah diperbaiki
    #    lewat kuis ulang tidak terus dianggap lemah.
    recent_attempts = (
        user.quiz_attempts.filter(status="submitted")
        .select_related("material__subject")
        .order_by("-submitted_at", "-started_at")[:10]
    )

    weak_topics_dict = {}
    seen_materials = set()
    for att in recent_attempts:
        if not att.material:
            continue
        m_id = att.material.pk
        if m_id in seen_materials:
            continue
        seen_materials.add(m_id)

        if att.percent < 70.0 or att.ended_early:
            weak_topics_dict[m_id] = {
                "material_id": m_id,
                "title": att.material.title,
                "subject": att.material.subject.name if att.material.subject else "-",
                "last_score": att.percent,
                "reason": "Perlu penguatan konsep (skor kuis terakhir di bawah 70%)"
                if att.percent < 70.0
                else "Kuis gugur lebih awal",
            }

    weak_topics = list(weak_topics_dict.values())[:3]

    # 2. Rekomendasi materi berikutnya sesuai jenjang & kelas murid
    completed_ids = UserMaterialProgress.objects.filter(
        user=user,
        status=UserMaterialProgress.Status.COMPLETED,
    ).values_list("material_id", flat=True)

    materials_query = Material.objects.filter(status=Material.Status.PUBLISHED).exclude(
        id__in=completed_ids
    ).select_related("subject__level")

    if profile and profile.education_level:
        materials_query = materials_query.filter(subject__level=profile.education_level)
    if kelas:
        materials_query = materials_query.filter(kelas=kelas)

    next_candidates = list(materials_query[:3])
    # Jika tidak ada yang cocok tepat dengan kelas, ambil yang satu jenjang
    if not next_candidates and profile and profile.education_level:
        next_candidates = list(
            Material.objects.filter(
                status=Material.Status.PUBLISHED,
                subject__level=profile.education_level,
            )
            .exclude(id__in=completed_ids)
            .select_related("subject__level")[:3]
        )

    next_topics = [
        {
            "material_id": m.pk,
            "title": m.title,
            "subject": m.subject.name if m.subject else "-",
            "kelas": m.kelas,
            "reason": "Materi kurikulum berikutnya yang belum kamu pelajari",
        }
        for m in next_candidates
    ]

    # 3. Buat narasi personal menggunakan AI Tutor Gemini (dengan fallback)
    personalized_message = _generate_ai_message(user, nama, weak_topics, next_topics)

    return {
        "personalized_message": personalized_message,
        "weak_topics": weak_topics,
        "next_topics": next_topics,
    }


def _generate_ai_message(user, nama, weak_topics, next_topics):
    # The name is added locally. Scores, identifiers and grade stay on the server.
    try:
        provider = get_provider()
        if not isinstance(provider, NullProvider):
            prompt = safe_data(
                user,
                ulang=", ".join(w["title"] for w in weak_topics),
                berikutnya=", ".join(n["title"] for n in next_topics),
            )
            digest = hashlib.sha256(prompt.encode()).hexdigest()
            key = f"tutor-recommendation:{user.pk}:{digest}"
            reply = cache.get(key)
            if not reply:
                reply = student_completion(
                    provider, user,
                    system_prompt=(
                        "Berikan 2-3 kalimat ramah tentang topik yang perlu diulang dan "
                        "materi berikutnya. Jangan menebak nama, kelas, atau nilai siswa."
                    ),
                    user_prompt=prompt, max_tokens=300,
                ).strip()
                if len(reply) > 10:
                    cache.set(key, reply, settings.AI_RECOMMENDATION_CACHE_SECONDS)
            if len(reply) > 10:
                return f"Halo {nama}! {reply}"
    except Exception:
        logger.info("Rekomendasi menggunakan narasi lokal.")
    return _fallback_message(nama, weak_topics, next_topics)


def _fallback_message(nama: str, weak_topics: list[dict], next_topics: list[dict]) -> str:
    """Pesan cadangan jika AI offline atau kuota terbatas."""
    if weak_topics:
        target = weak_topics[0]
        return (
            f"Halo {nama}! Tetap semangat belajar ya! Berdasarkan riwayat kuis terakhirmu, "
            f"kamu bisa coba mengulang materi '{target['title']}' ({target['subject']}) "
            "untuk memperkuat pemahaman konsep sebelum melanjutkan ke tantangan berikutnya."
        )
    if next_topics:
        target = next_topics[0]
        return (
            f"Halo {nama}! Perjalanan belajarmu berjalan sangat baik. "
            f"Yuk lanjut jelajahi materi '{target['title']}' ({target['subject']}) "
            "untuk terus mengumpulkan XP dan meningkatkan rank petualangmu!"
        )
    return (
        f"Halo {nama}! Kamu sudah menyelesaikan banyak materi pembelajaran dengan luar biasa. "
        "Pertahankan streak belajarmu dan asah kemampuanmu dengan mengulang kuis di tingkat kesulitan lebih tinggi!"
    )

