"""Orkestrasi sesi kuis.

Modul ini menjadi batas antara Django/ORM dan logika murni di
`eduquest_logic`. Kunci jawaban hanya dipakai di server.
"""

from __future__ import annotations

import logging
import random
from dataclasses import replace

from django.conf import settings
from django.utils import timezone

from eduquest_logic.adaptive_engine import DEFAULT_CONFIG as ADAPTIVE_CONFIG
from eduquest_logic.adaptive_engine import Attempt, decide
from eduquest_logic.gamification import DEFAULT as GAMIFICATION, level_from_xp
from eduquest_logic.question_selector import ALLOWED_STATUS, public_view, select_questions
from eduquest_logic.relevance import build_idf_from_terms, keywords, score_terms

from apps.core.transactions import atomic_write
from apps.core.errors import (
    InvalidAnswerPayload,
    LevelLocked,
    NoLivesAvailable,
    NoQuestionsAvailable,
    NotFoundError,
    QuestionAlreadyResolved,
    QuizAlreadySubmitted,
    QuizNotInProgress,
)
from apps.learning.constants import QUIZ_LEVEL_LABELS, is_valid_kelas
from apps.learning.models import (
    Material,
    Question,
    QuestionReport,
    QuizAttempt,
    QuizQuestion,
)
from apps.progress.constants import MAX_LIVES
from apps.progress.services import (
    award_achievement,
    award_xp,
    current_difficulty,
    get_or_create_progress,
    get_subject_progress,
    mark_material_in_progress,
    rank_context,
    record_adaptation,
)
from apps.progress.models import XPTransaction
from apps.tutor.services.hint_service import generate_hint

logger = logging.getLogger(__name__)

RECENT_HISTORY_WINDOW = 30


def _recent_question_ids(user, limit: int | None = None) -> set[int]:
    limit = limit or settings.QUIZ_RECENT_QUESTION_WINDOW
    ids = (
        QuizQuestion.objects.filter(attempt__user=user)
        .order_by("-attempt__started_at", "-order")
        .values_list("question_id", flat=True)[:limit]
    )
    return set(ids)


def question_explanation(question: Question) -> str:
    """Penjelasan jawaban dengan fallback dari opsi yang benar."""
    explanation = (question.explanation or "").strip()
    if explanation:
        return explanation

    correct_key = (question.correct_option or "").strip().upper()
    if not correct_key:
        return ""

    correct_text = ""
    for option in question.options or []:
        if str(option.get("key", "")).strip().upper() == correct_key:
            correct_text = str(option.get("text", "")).strip()
            break

    if correct_text:
        return f"Jawaban benar: {correct_key}. {correct_text}"
    return f"Jawaban benar: {correct_key}."


def question_dto(quiz_question: QuizQuestion, *, include_review: bool = False) -> dict:
    """DTO soal yang aman dikirim ke browser.

    Kunci jawaban dan penjelasan hanya muncul saat sesi sudah selesai.
    """
    question = quiz_question.question
    payload = public_view(question.selection_dict())
    payload["id"] = question.pk
    payload["difficulty"] = quiz_question.difficulty
    payload["order"] = quiz_question.order
    payload["attempts"] = quiz_question.attempts
    payload["is_resolved"] = quiz_question.is_resolved
    payload["hint_used"] = quiz_question.hint_used

    if include_review and quiz_question.hint_used:
        payload["hint"] = quiz_question.hint_text
        payload["hint_source"] = quiz_question.hint_source

    if include_review:
        payload["selected_option"] = quiz_question.selected_option
        payload["is_correct"] = quiz_question.is_correct
        payload["correct_option"] = question.correct_option
        payload["explanation"] = question_explanation(question)

    return payload


def attempt_dto(attempt: QuizAttempt, *, include_review: bool = False) -> dict:
    questions = list(
        attempt.quiz_questions.select_related("question").order_by("order")
    )
    review = include_review or attempt.status == QuizAttempt.Status.SUBMITTED
    return {
        "id": attempt.pk,
        "material": (
            {"id": attempt.material_id, "title": attempt.material.title}
            if attempt.material_id
            else None
        ),
        "status": attempt.status,
        "target_difficulty": attempt.target_difficulty,
        "selection_fallback": attempt.selection_fallback,
        "selection_notes": attempt.selection_notes,
        "total_questions": attempt.total_questions or len(questions),
        "correct_count": attempt.correct_count,
        "wrong_count": attempt.wrong_count,
        "unanswered_count": attempt.unanswered_count,
        "percent": attempt.percent,
        "xp_gained": attempt.xp_gained,
        "lives_lost": attempt.lives_lost,
        "ended_early": attempt.ended_early,
        "started_at": attempt.started_at,
        "submitted_at": attempt.submitted_at,
        "questions": [
            question_dto(quiz_question, include_review=review)
            for quiz_question in questions
        ],
    }


def _level_options(target: int, unlocked: int) -> list[dict]:
    return [
        {
            "difficulty": difficulty,
            "label": QUIZ_LEVEL_LABELS[difficulty],
            "locked": difficulty > unlocked,
            "selected": difficulty == target,
        }
        for difficulty in (1, 2, 3)
    ]


def _context_payload(user, attempt: QuizAttempt, subject_progress, rank_info: dict) -> dict:
    return {
        "attempt_id": attempt.pk,
        "lives": subject_progress.lives,
        "max_lives": MAX_LIVES,
        "next_life_at": subject_progress.next_life_at,
        "seconds_to_next_life": subject_progress.seconds_to_next_life,
        "subject": {
            "id": subject_progress.subject_id,
            "name": subject_progress.subject.name,
        },
        "total_xp": rank_info["xp"],
        "level": rank_info["level"],
        "rank": rank_info["rank"],
        "next_rank": rank_info["next_rank"],
        "xp_to_next_rank": rank_info["xp_to_next_rank"],
        "unlocked_difficulty": rank_info["unlocked_difficulty"],
        "levels": _level_options(attempt.target_difficulty, rank_info["unlocked_difficulty"]),
    }


def _question_document(question) -> str:
    options = " ".join(
        str(option.get("text", "")) for option in question.options or []
    )
    return f"{question.question_text} {options}".strip()


def _material_text(material) -> str:
    return " ".join(
        part
        for part in (material.title, material.topic or "", material.content or "")
        if part
    )


TOPIC_MATCH_BOOST = 1.0
TOPIC_MISMATCH_SCORE = -1.0
# Pemetaan topik otomatis ada yang lemah (mis. satu kata kunci kebetulan sama),
# jadi soal bertopik sama tetap harus punya sedikit kemiripan dengan materi.
TOPIC_KEYWORD_MIN = 0.20


def _material_relevance(pool, material) -> dict[int, float]:
    """Skor kecocokan tiap soal dengan materi (0..1) memakai IDF bank soal.

    Soal yang punya kode topik berbeda dengan materi diberi skor negatif agar
    tidak muncul di kuis materi ini. Soal tanpa kode topik (belum dipetakan)
    tetap dinilai dari kemiripan kata kunci. Soal yang ternyata lebih cocok
    dengan materi lain pada mapel yang sama juga diberi skor negatif.
    """
    questions = list(pool)
    documents = [_question_document(question) for question in questions]
    document_terms = [keywords(document) for document in documents]
    idf = build_idf_from_terms(document_terms)
    own_terms = set(keywords(_material_text(material)))
    material_topic = (material.topic_code or "").strip().lower()

    siblings = list(
        Material.objects.filter(
            subject=material.subject,
            status=Material.Status.PUBLISHED,
        ).exclude(pk=material.pk)
    )
    sibling_terms = [set(keywords(_material_text(sibling))) for sibling in siblings]

    relevance: dict[int, float] = {}
    for question, terms in zip(questions, document_terms):
        own = score_terms(terms, own_terms, idf)

        # Relasi foreign key adalah sumber kebenaran utama. Soal yang sudah
        # ditautkan ke materi lain tidak boleh muncul hanya karena kode
        # topiknya kebetulan sama.
        if question.material_id:
            if question.material_id == material.pk:
                relevance[question.pk] = TOPIC_MATCH_BOOST + own
            else:
                relevance[question.pk] = TOPIC_MISMATCH_SCORE
            continue

        question_topic = (question.topic_code or "").strip().lower()

        if material_topic and question_topic:
            if question_topic == material_topic:
                relevance[question.pk] = (
                    TOPIC_MATCH_BOOST + own if own >= TOPIC_KEYWORD_MIN else own
                )
            else:
                relevance[question.pk] = TOPIC_MISMATCH_SCORE
            continue

        best_other = max(
            (score_terms(terms, terms_other, idf) for terms_other in sibling_terms),
            default=0.0,
        )
        relevance[question.pk] = own if own >= best_other else own - best_other
    return relevance


_quiz_transaction = atomic_write(busy_code="quiz_busy", busy_status=409)


@_quiz_transaction
def start_quiz(user, material: Material, *, requested_difficulty: int | None = None) -> dict:
    """Membuat (atau melanjutkan) sesi kuis 5 soal untuk satu materi."""
    if material.status != Material.Status.PUBLISHED:
        raise NotFoundError("Materi tidak tersedia.", code="material_not_published")

    rank_info = rank_context(user)
    unlocked = rank_info["unlocked_difficulty"]

    if requested_difficulty is not None and int(requested_difficulty) > unlocked:
        label = QUIZ_LEVEL_LABELS.get(int(requested_difficulty), str(requested_difficulty))
        raise LevelLocked(
            f"Tingkat {label} masih terkunci. Kumpulkan XP dan capai rank berikutnya "
            "untuk membukanya."
        )

    subject_progress = get_subject_progress(user, material.subject)
    if subject_progress.lives <= 0:
        seconds = subject_progress.seconds_to_next_life
        raise NoLivesAvailable(
            f"Nyawa {material.subject.name} habis. "
            f"Nyawa berikutnya pulih dalam {seconds // 60 if seconds else 0} menit."
        )

    existing = (
        QuizAttempt.objects.filter(
            user=user,
            material=material,
            status=QuizAttempt.Status.IN_PROGRESS,
        )
        .prefetch_related("quiz_questions__question")
        .first()
    )
    if existing and existing.quiz_questions.exists():
        mark_material_in_progress(user, material)
        return {
            "attempt": attempt_dto(existing),
            "reused": True,
            **_context_payload(user, existing, subject_progress, rank_info),
        }

    if existing:
        # A legacy partial write may have left a session without questions.
        existing.status = QuizAttempt.Status.EXPIRED
        existing.save(update_fields=["status"])

    target = requested_difficulty or current_difficulty(user, material)
    target = max(ADAPTIVE_CONFIG.min_level, min(ADAPTIVE_CONFIG.max_level, int(target)))
    target = min(target, unlocked)
    target = max(1, target)

    def select_from(pool):
        bank = [question.selection_dict() for question in pool]
        return select_questions(
            bank,
            jenjang=material.subject.level.code,
            mapel=material.subject.name,
            target_difficulty=target,
            n=settings.QUIZ_QUESTIONS_PER_SESSION,
            recent_ids=_recent_question_ids(user),
            rng=random.Random(),
            relevance=_material_relevance(pool, material),
            min_relevance=settings.QUIZ_MIN_RELEVANCE,
        )

    pool = Question.objects.filter(
        subject=material.subject,
        level=material.subject.level,
        is_active=True,
        review_status__in=ALLOWED_STATUS,
    )
    selection = None
    if material.kelas:
        level_code = material.subject.level.code
        candidate_classes = [
            k
            for k in range(material.kelas, material.kelas + 3)
            if is_valid_kelas(level_code, k)
        ]
        for idx, target_kelas in enumerate(candidate_classes):
            selection = select_from(pool.filter(kelas=target_kelas))
            if selection.questions:
                if idx == 0:
                    selection.notes.insert(
                        0,
                        f"Soal diprioritaskan untuk kelas {target_kelas}.",
                    )
                else:
                    selection.fallback = True
                    selection.notes.insert(
                        0,
                        f"Soal kelas {material.kelas} belum tersedia; memakai soal kelas "
                        f"{target_kelas} pada jenjang yang sama.",
                    )
                break
        if selection is None or not selection.questions:
            selection = select_from(pool)
            if selection.questions:
                selection.fallback = True
                selection.notes.insert(
                    0,
                    f"Soal kelas {material.kelas} belum tersedia; memakai soal lain "
                    "pada jenjang yang sama.",
                )
    else:
        selection = select_from(pool)

    if selection is None or not selection.questions:
        raise NoQuestionsAvailable(
            "Belum ada soal yang cocok untuk materi ini. Materi tetap dapat dibaca."
        )

    attempt = QuizAttempt.objects.create(
        user=user,
        material=material,
        target_difficulty=target,
        level_before=level_from_xp(get_or_create_progress(user).xp),
        total_questions=len(selection.questions),
        selection_fallback=selection.fallback,
        selection_notes=selection.notes,
    )

    chosen_ids = [q["source_id"] for q in selection.questions]
    question_map = {q.pk: q for q in pool.filter(pk__in=chosen_ids)}
    QuizQuestion.objects.bulk_create(
        [
            QuizQuestion(
                attempt=attempt,
                question=question_map[question_id],
                order=index,
                difficulty=question_map[question_id].difficulty,
            )
            for index, question_id in enumerate(chosen_ids, start=1)
        ]
    )

    mark_material_in_progress(user, material)
    attempt.refresh_from_db()

    return {
        "attempt": attempt_dto(attempt),
        "reused": False,
        **_context_payload(user, attempt, subject_progress, rank_info),
    }


def get_attempt(user, attempt_id: int) -> QuizAttempt:
    try:
        return (
            QuizAttempt.objects.select_related("material__subject__level")
            .prefetch_related("quiz_questions__question")
            .get(pk=attempt_id, user=user)
        )
    except QuizAttempt.DoesNotExist as exc:
        raise NotFoundError("Sesi kuis tidak ditemukan.") from exc


def _next_question(attempt: QuizAttempt) -> QuizQuestion | None:
    return (
        attempt.quiz_questions.select_related("question")
        .filter(is_resolved=False)
        .order_by("order")
        .first()
    )


def attempt_payload(user, attempt_id: int) -> dict:
    attempt = get_attempt(user, attempt_id)
    if not attempt.material_id:
        raise NotFoundError("Materi sesi ini tidak tersedia.", code="material_deleted")
    rank_info = rank_context(user)
    subject_progress = get_subject_progress(user, attempt.material.subject)
    payload = {
        "attempt": attempt_dto(
            attempt,
            include_review=attempt.status == QuizAttempt.Status.SUBMITTED,
        ),
        **_context_payload(user, attempt, subject_progress, rank_info),
    }
    if attempt.status == QuizAttempt.Status.SUBMITTED:
        payload["summary"] = _summary_payload(user, attempt)
    else:
        next_question = _next_question(attempt)
        payload["next_question"] = question_dto(next_question) if next_question else None
    return payload


def _summary_payload(user, attempt: QuizAttempt) -> dict:
    quiz_questions = list(
        attempt.quiz_questions.select_related("question").order_by("order")
    )
    total = len(quiz_questions)
    correct = sum(
        1 for qq in quiz_questions if qq.is_resolved and qq.is_correct is True
    )
    # Soal yang sudah dicoba tetapi belum selesai dihitung salah. Soal yang
    # belum pernah dicoba tetap dihitung tidak dijawab.
    wrong = sum(
        1
        for qq in quiz_questions
        if qq.attempts > 0 and not (qq.is_resolved and qq.is_correct is True)
    )
    unanswered = sum(1 for qq in quiz_questions if qq.attempts == 0)
    percent = round(correct / total * 100, 2) if total else 0.0

    subject_progress = get_subject_progress(user, attempt.material.subject)
    level_before = attempt.level_before
    level_after = attempt.level_after
    adaptation = (
        attempt.adaptation_events.order_by("-created_at", "-id").first()
        if attempt.pk
        else None
    )

    return {
        "score": {
            "total": total,
            "correct": correct,
            "wrong": wrong,
            "unanswered": unanswered,
            "percent": percent,
        },
        "reward": {
            "xp_gained": attempt.xp_gained,
            "lives": subject_progress.lives,
            "lives_lost": attempt.lives_lost,
            "level_before": level_before,
            "level_after": level_after,
            "leveled_up": level_before is not None and level_after is not None and level_after > level_before,
            "ended_early": attempt.ended_early,
        },
        "adaptation": (
            {
                "action": adaptation.action,
                "previous_difficulty": adaptation.previous_difficulty,
                "next_difficulty": adaptation.next_difficulty,
                "rule_name": adaptation.rule_name,
                "reason": adaptation.reason,
                "accuracy": adaptation.accuracy,
                "n_used": adaptation.n_used,
            }
            if adaptation
            else None
        ),
        "answers": [
            {
                "question_id": qq.question_id,
                "order": qq.order,
                "selected_option": qq.selected_option,
                "correct_option": qq.question.correct_option,
                "is_correct": (
                    qq.is_correct
                    if qq.is_resolved
                    else (False if qq.attempts else None)
                ),
                "is_resolved": qq.is_resolved,
                "attempts": qq.attempts,
                "wrong_attempts": qq.attempts - (1 if qq.is_correct is True else 0),
                "hint": qq.hint_text if qq.hint_used else "",
                "hint_source": qq.hint_source if qq.hint_used else "",
                "explanation": question_explanation(qq.question),
            }
            for qq in quiz_questions
        ],
    }


def _had_wrong_attempt(quiz_question: QuizQuestion) -> bool:
    """Benar bila soal pernah dijawab salah, termasuk yang akhirnya benar."""
    if quiz_question.attempts <= 0:
        return False
    if quiz_question.is_resolved and quiz_question.is_correct is True:
        return quiz_question.attempts > 1
    return True


def _ensure_review_hints(user, attempt: QuizAttempt, quiz_questions: list[QuizQuestion]) -> None:
    """Buat hint untuk soal yang pernah salah saat sesi berakhir karena nyawa habis."""
    material = attempt.material
    for quiz_question in quiz_questions:
        if quiz_question.hint_used or not _had_wrong_attempt(quiz_question):
            continue
        try:
            hint, source = generate_hint(user, quiz_question.question, material)
        except Exception:
            logger.exception(
                "Gagal membuat hint review untuk quiz_question=%s", quiz_question.pk
            )
            continue
        quiz_question.hint_used = True
        quiz_question.hint_text = hint
        quiz_question.hint_source = source
        quiz_question.save(
            update_fields=["hint_used", "hint_text", "hint_source"]
        )


def _finalize_attempt(user, attempt: QuizAttempt, *, ended_early: bool) -> dict:
    quiz_questions = list(
        attempt.quiz_questions.select_related("question").order_by("order")
    )
    total = len(quiz_questions)
    correct = sum(
        1 for qq in quiz_questions if qq.is_resolved and qq.is_correct is True
    )
    wrong = sum(
        1
        for qq in quiz_questions
        if qq.attempts > 0 and not (qq.is_resolved and qq.is_correct is True)
    )
    unanswered = sum(1 for qq in quiz_questions if qq.attempts == 0)
    previous_difficulty = attempt.target_difficulty
    unlocked = rank_context(user)["unlocked_difficulty"]

    attempt.status = QuizAttempt.Status.SUBMITTED
    attempt.submitted_at = timezone.now()
    attempt.total_questions = total
    attempt.correct_count = correct
    attempt.wrong_count = wrong
    attempt.unanswered_count = unanswered
    attempt.percent = round(correct / total * 100, 2) if total else 0.0
    attempt.ended_early = ended_early
    attempt.save(
        update_fields=[
            "status",
            "submitted_at",
            "total_questions",
            "correct_count",
            "wrong_count",
            "unanswered_count",
            "percent",
            "ended_early",
        ]
    )

    decision = _decide_adaptation(
        user=user,
        attempt=attempt,
        current=previous_difficulty,
        quiz_questions=quiz_questions,
        max_level=unlocked,
    )
    record_adaptation(user, attempt.material, attempt, decision)

    xp_before = get_or_create_progress(user).xp
    award_achievement(user, "first-quiz")
    if total and correct == total:
        award_achievement(user, "perfect-score")
    bonus_xp = max(0, get_or_create_progress(user).xp - xp_before)
    attempt.xp_gained += bonus_xp
    attempt.level_after = level_from_xp(xp_before + bonus_xp)
    attempt.save(update_fields=["xp_gained", "level_after"])

    return _summary_payload(user, attempt)


def _answer_context(
    user,
    attempt: QuizAttempt,
    subject_progress,
    *,
    correct: bool,
    retry: bool,
    revealed: bool,
    hint: str | None,
    hint_source: str,
    xp_gained: int,
    session_ended: bool,
    summary: dict | None,
    answered_question: QuizQuestion | None,
) -> dict:
    rank_info = rank_context(user)
    next_question = None if session_ended else _next_question(attempt)
    payload = {
        **_context_payload(user, attempt, subject_progress, rank_info),
        "correct": correct,
        "retry": retry,
        "revealed": revealed,
        "hint": hint,
        "hint_source": hint_source,
        "xp_gained": xp_gained,
        "session_ended": session_ended,
        "summary": summary,
        "answered_question_id": answered_question.question_id if answered_question else None,
        "selected_option": answered_question.selected_option if answered_question else None,
        "is_correct": answered_question.is_correct if answered_question else None,
        "correct_option": (
            answered_question.question.correct_option
            if revealed and answered_question
            else None
        ),
        "explanation": (
            question_explanation(answered_question.question)
            if revealed and answered_question
            else None
        ),
        "next_question": question_dto(next_question) if next_question else None,
    }
    return payload


def answer_question(user, attempt_id: int, question_id: int, option: str) -> dict:
    result = _save_answer(user, attempt_id, question_id, option)
    summary = result.get("summary")
    if summary and summary["reward"]["ended_early"]:
        # The score and lives are committed before any provider or network call.
        try:
            attempt = get_attempt(user, attempt_id)
            questions = list(attempt.quiz_questions.select_related("question"))
            _ensure_review_hints(user, attempt, questions)
            by_id = {q.question_id: q for q in questions}
            for answer in summary["answers"]:
                item = by_id[answer["question_id"]]
                answer.update(hint=item.hint_text, hint_source=item.hint_source)
        except Exception:
            logger.exception("Hint tidak tersedia untuk sesi %s", attempt_id)
    return result


@_quiz_transaction
def _save_answer(user, attempt_id: int, question_id: int, option: str) -> dict:
    """Memproses satu jawaban dan langsung memberi umpan balik."""
    try:
        attempt = (
            QuizAttempt.objects.select_for_update()
            .select_related("material__subject__level")
            .get(pk=attempt_id, user=user)
        )
    except QuizAttempt.DoesNotExist as exc:
        raise NotFoundError("Sesi kuis tidak ditemukan.") from exc

    if attempt.status == QuizAttempt.Status.SUBMITTED:
        raise QuizAlreadySubmitted("Sesi kuis ini sudah selesai.")
    if attempt.status != QuizAttempt.Status.IN_PROGRESS:
        raise QuizNotInProgress("Sesi kuis ini tidak dapat dijawab.")
    if attempt.material is None:
        raise NotFoundError("Materi sesi ini tidak tersedia.")

    subject_progress = get_subject_progress(user, attempt.material.subject, lock=True)
    if subject_progress.lives <= 0:
        summary = _finalize_attempt(user, attempt, ended_early=True)
        return _answer_context(
            user,
            attempt,
            subject_progress,
            correct=False,
            retry=False,
            revealed=False,
            hint=None,
            hint_source="",
            xp_gained=0,
            session_ended=True,
            summary=summary,
            answered_question=None,
        )

    try:
        quiz_question = (
            attempt.quiz_questions.select_for_update()
            .select_related("question")
            .get(question_id=question_id)
        )
    except QuizQuestion.DoesNotExist as exc:
        raise InvalidAnswerPayload(
            f"Soal {question_id} bukan bagian dari sesi ini."
        ) from exc

    if quiz_question.is_resolved:
        raise QuestionAlreadyResolved("Soal ini sudah dijawab dan tidak bisa diulang.")

    expected_order = (
        attempt.quiz_questions.filter(is_resolved=False)
        .order_by("order")
        .values_list("order", flat=True)
        .first()
    )
    if expected_order is not None and quiz_question.order != expected_order:
        raise InvalidAnswerPayload(
            "Selesaikan soal sebelumnya terlebih dahulu. "
            "Jawaban salah tidak boleh dilewati."
        )

    normalised = (option or "").strip().upper()
    keys = {
        str(item.get("key", "")).strip().upper()
        for item in quiz_question.question.options or []
    }
    if normalised not in keys:
        raise InvalidAnswerPayload(
            f"Opsi {option!r} tidak valid. Pilih salah satu: {', '.join(sorted(keys))}."
        )

    now = timezone.now()
    is_correct = normalised == quiz_question.question.correct_option.strip().upper()
    quiz_question.attempts += 1
    quiz_question.selected_option = normalised
    xp_gained = 0
    retry = False
    revealed = False
    hint = None
    hint_source = ""
    ended_early = False

    if is_correct:
        quiz_question.is_correct = True
        quiz_question.is_resolved = True
        quiz_question.answered_at = now
        quiz_question.save()
        xp_gained, _ = award_xp(
            user,
            GAMIFICATION.xp_per_correct,
            reason=XPTransaction.Reason.CORRECT_ANSWER,
            reference=f"quiz:{attempt.pk}:question:{quiz_question.pk}",
            idempotency_key=f"correct:{user.pk}:{quiz_question.question_id}",
        )
        attempt.xp_gained += xp_gained
        attempt.correct_count += 1
    else:
        lost = subject_progress.lose_life(now=now)
        attempt.lives_lost += lost
        quiz_question.is_correct = False
        quiz_question.answered_at = now

        if subject_progress.lives > 0:
            # Jawaban salah: soal tetap sama dan siswa mencoba lagi tanpa hint.
            retry = True
        else:
            # Nyawa habis: sesi berakhir, soal ini tetap belum terselesaikan.
            ended_early = True

        # Soal yang masih salah tetap belum terselesaikan sehingga bisa diulang.
        quiz_question.is_resolved = False
        quiz_question.save(
            update_fields=[
                "attempts",
                "selected_option",
                "is_correct",
                "is_resolved",
                "answered_at",
            ]
        )

    attempt.save(
        update_fields=[
            "xp_gained",
            "correct_count",
            "lives_lost",
        ]
    )

    all_resolved = not attempt.quiz_questions.filter(is_resolved=False).exists()
    session_ended = ended_early or all_resolved
    if session_ended:
        revealed = True
    summary = None
    if session_ended:
        summary = _finalize_attempt(user, attempt, ended_early=ended_early)

    return _answer_context(
        user,
        attempt,
        subject_progress,
        correct=is_correct,
        retry=retry,
        revealed=revealed,
        hint=hint,
        hint_source=hint_source,
        xp_gained=xp_gained,
        session_ended=session_ended,
        summary=summary,
        answered_question=quiz_question,
    )


def _decide_adaptation(
    user,
    attempt: QuizAttempt,
    current: int,
    quiz_questions: list[QuizQuestion],
    *,
    max_level: int,
):
    reported_ids = set(
        QuestionReport.objects.filter(
            user=user,
            question_id__in=[q.question_id for q in quiz_questions],
        ).values_list("question_id", flat=True)
    )

    history = list(
        QuizQuestion.objects.filter(
            attempt__user=user,
            attempt__material=attempt.material,
            attempt__status=QuizAttempt.Status.SUBMITTED,
        )
        .exclude(attempt_id=attempt.pk)
        .order_by("-attempt__submitted_at", "-order")
        .values_list("difficulty", "is_correct", "question_id")[:RECENT_HISTORY_WINDOW]
    )
    history.reverse()

    attempts = [
        Attempt(difficulty=difficulty, is_correct=is_correct, excluded=qid in reported_ids)
        for difficulty, is_correct, qid in history
    ]
    attempts.extend(
        Attempt(
            difficulty=qq.difficulty,
            is_correct=(
                qq.is_correct
                if qq.is_resolved
                else (False if qq.attempts else None)
            ),
            excluded=qq.question_id in reported_ids,
        )
        for qq in quiz_questions
    )

    config = replace(
        ADAPTIVE_CONFIG,
        max_level=max(ADAPTIVE_CONFIG.min_level, min(ADAPTIVE_CONFIG.max_level, max_level)),
    )
    return decide(attempts, current, config)
