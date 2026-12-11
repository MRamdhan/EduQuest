"""Dashboard utama Django Admin EduQuest.

Semua angka dihitung dari model yang ada; tidak ada tabel ringkasan baru.
"""

from __future__ import annotations

from datetime import datetime

from django.contrib import admin
from django.db.models import Count
from django.db.models.functions import TruncMonth
from django.template.response import TemplateResponse
from django.utils import timezone

from apps.learning.permissions import DASHBOARD_PERMISSIONS

from apps.learning.models import (
    Material,
    Question,
    QuestionReport,
    QuizAttempt,
)

PENDING_STATUSES = (Question.ReviewStatus.IMPORTED, Question.ReviewStatus.VALIDATED)
REVIEWED_STATUSES = (Question.ReviewStatus.REVIEWED, Question.ReviewStatus.PUBLISHED)
MONTH_NAMES = ["Jan", "Feb", "Mar", "Apr", "Mei", "Jun", "Jul", "Agu", "Sep", "Okt", "Nov", "Des"]
REASON_LABELS = {
    "wrong_key": "Kunci jawaban diduga salah",
    "unclear": "Soal atau opsi tidak jelas",
    "typo": "Salah ketik",
    "off_topic": "Tidak sesuai materi",
    "other": "Lainnya",
}


def summary_counts() -> dict:
    """Angka yang dipakai sidebar dan kartu dashboard.

    ``materials`` sengaja menghitung semua status (draf, terbit, arsip) agar
    admin melihat total konten. Halaman mata pelajaran memakai endpoint publik
    yang hanya menghitung materi terbit, sehingga rincian status ikut
    dikirim untuk ditampilkan di kartu dashboard.
    """
    total_questions = Question.objects.count()
    reviewed = Question.objects.filter(review_status__in=REVIEWED_STATUSES).count()
    material_status = {
        row["status"]: row["total"]
        for row in Material.objects.values("status").annotate(total=Count("id"))
    }
    return {
        "materials": Material.objects.count(),
        "materials_published": material_status.get(Material.Status.PUBLISHED, 0),
        "materials_draft": material_status.get(Material.Status.DRAFT, 0),
        "materials_archived": material_status.get(Material.Status.ARCHIVED, 0),
        "questions": total_questions,
        "pending_questions": Question.objects.filter(
            is_active=True, review_status__in=PENDING_STATUSES
        ).count(),
        "open_reports": QuestionReport.objects.filter(
            status=QuestionReport.Status.OPEN
        ).count(),
        "reviewed_percent": round(reviewed * 100 / total_questions) if total_questions else 0,
    }


def _month_start(year: int, month: int) -> datetime:
    return timezone.make_aware(datetime(year, month, 1))


def _shift_month(year: int, month: int, delta: int) -> tuple[int, int]:
    index = year * 12 + (month - 1) + delta
    return index // 12, index % 12 + 1


def _activity(months: int) -> dict:
    now = timezone.localtime()
    start_year, start_month = _shift_month(now.year, now.month, -(months - 1))
    rows = (
        QuizAttempt.objects.filter(started_at__gte=_month_start(start_year, start_month))
        .annotate(month=TruncMonth("started_at"))
        .values("month")
        .annotate(total=Count("id"))
    )
    found = {(row["month"].year, row["month"].month): row["total"] for row in rows}

    points = []
    for offset in range(months):
        year, month = _shift_month(start_year, start_month, offset)
        points.append(
            {
                "label": MONTH_NAMES[month - 1],
                "year": year,
                "count": found.get((year, month), 0),
            }
        )

    width, height = 640, 200
    maximum = max((point["count"] for point in points), default=0) or 1
    step = width / max(1, len(points) - 1)
    for index, point in enumerate(points):
        point["x"] = round(index * step, 1)
        point["y"] = round(height - (point["count"] / maximum) * (height - 24), 1)

    line = " ".join(f"{point['x']},{point['y']}" for point in points)
    area = (
        f"M 0,{height} L "
        + " L ".join(f"{point['x']},{point['y']}" for point in points)
        + f" L {width},{height} Z"
    )
    return {
        "points": points,
        "line": line,
        "area": area,
        "total": sum(point["count"] for point in points),
        "max": max((point["count"] for point in points), default=0),
    }


def dashboard_view(request):
    if not request.user.has_perms(DASHBOARD_PERMISSIONS):
        return admin.site.index(request)

    try:
        months = int(request.GET.get("months", 6))
    except (TypeError, ValueError):
        months = 6
    if months not in (6, 12):
        months = 6

    reports = []
    for report in QuestionReport.objects.select_related("question", "user")[:6]:
        reports.append(
            {
                "id": report.pk,
                "question": report.question.question_text[:90],
                "user": report.user.get_username(),
                "reason": REASON_LABELS.get(report.reason, report.reason),
                "status": report.get_status_display(),
                "status_value": report.status,
                "created_at": report.created_at,
            }
        )

    stats = summary_counts()
    context = {
        **admin.site.each_context(request),
        "title": "Dashboard",
        "subtitle": "Ringkasan konten dan aktivitas belajar",
        "stats": stats,
        "activity": _activity(months),
        "months": months,
        "month_options": [(6, "6 bulan"), (12, "12 bulan")],
        "recent_reports": reports,
    }
    return TemplateResponse(request, "admin/eduquest_dashboard.html", context)
