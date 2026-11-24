"""Generator soal pilihan ganda dari materi memakai provider AI.

Kunci API yang dikirim dari form admin hanya diteruskan ke provider untuk satu
permintaan ini. Kunci tidak disimpan, tidak dicatat ke database, dan tidak
pernah masuk ke pesan galat.
"""

from __future__ import annotations

import json
import logging
import re
from dataclasses import dataclass, field

from django.conf import settings
from django.core.exceptions import ValidationError
from django.db import transaction

from apps.core.errors import ProviderUnavailable
from apps.learning.models import Material, Question, QuestionGeneration
from apps.learning.services.question_import import (
    OPTION_KEYS,
    build_options,
    new_source_id,
)
from apps.tutor.services.provider import GeminiProvider, get_provider

logger = logging.getLogger(__name__)

MAX_GENERATED_QUESTIONS = 10

SYSTEM_PROMPT = (
    "Kamu adalah penyusun soal pilihan ganda untuk siswa SD/SMP/SMA di Indonesia. "
    "Tulis soal yang jelas, sesuai materi, dan memakai bahasa Indonesia baku. "
    "Balas HANYA dengan array JSON tanpa penjelasan tambahan."
)


@dataclass
class GenerationResult:
    created: int = 0
    errors: list[str] = field(default_factory=list)
    provider: str = ""
    model: str = ""

    @property
    def ok(self) -> bool:
        return not self.errors


def _prompt(material: Material, count: int, difficulty: int | None) -> str:
    excerpt = (material.content or "")[: settings.AI_MAX_CONTEXT_CHARS]
    level = material.subject.level.code
    difficulty_label = {1: "dasar", 2: "menengah", 3: "lanjut"}.get(difficulty, "campuran")
    return (
        f"Jenjang: {level}\n"
        f"Mapel: {material.subject.name}\n"
        f"Kelas: {material.kelas or '-'}\n"
        f"Topik: {material.topic or material.title}\n"
        f"Kode topik: {material.topic_code or '-'}\n"
        f"Tingkat kesulitan: {difficulty_label}\n\n"
        f"Materi:\n{excerpt}\n\n"
        f"Buat {count} soal pilihan ganda. Setiap objek memakai kunci: "
        '"question_text", "options" (objek berisi A sampai E, minimal A dan B), '
        '"correct_option" (huruf kunci), "explanation", "hint", "difficulty" (1-3). '
        "Jangan mengarang fakta di luar materi."
    )


def _parse_json(raw: str) -> list:
    text = (raw or "").strip()
    text = re.sub(r"^```[a-zA-Z]*\s*", "", text)
    text = re.sub(r"\s*```$", "", text)

    candidates = [text]
    start, end = text.find("["), text.rfind("]")
    if start != -1 and end > start:
        candidates.append(text[start : end + 1])
    start, end = text.find("{"), text.rfind("}")
    if start != -1 and end > start:
        candidates.append(text[start : end + 1])

    for candidate in candidates:
        try:
            data = json.loads(candidate)
        except json.JSONDecodeError:
            continue
        if isinstance(data, list):
            return data
        if isinstance(data, dict) and isinstance(data.get("questions"), list):
            return data["questions"]
    return []


def _options_from(item: dict) -> tuple[dict[str, str], list[str]]:
    errors: list[str] = []
    raw = item.get("options")
    texts: dict[str, str] = {}
    if isinstance(raw, dict):
        texts = {str(key).strip().upper(): str(value or "") for key, value in raw.items()}
    elif isinstance(raw, list):
        for entry in raw:
            if not isinstance(entry, dict):
                continue
            key = str(entry.get("key") or "").strip().upper()
            if key:
                texts[key] = str(entry.get("text") or "")
    else:
        errors.append("opsi jawaban tidak dikenali.")
    texts = {key: value for key, value in texts.items() if key in OPTION_KEYS}
    if len(build_options(texts)) < 2:
        errors.append("minimal dua opsi harus terisi.")
    return texts, errors


def _build_question(item: dict, material: Material, difficulty: int | None):
    errors: list[str] = []
    if not isinstance(item, dict):
        return None, ["soal bukan objek JSON."]

    question_text = str(item.get("question_text") or item.get("question") or "").strip()
    if not question_text:
        errors.append("teks soal kosong.")

    texts, option_errors = _options_from(item)
    errors.extend(option_errors)
    correct = str(item.get("correct_option") or item.get("correct") or "").strip().upper()
    if correct and correct not in texts:
        errors.append(f"kunci jawaban '{correct}' tidak ada di opsi.")

    item_difficulty = item.get("difficulty")
    try:
        item_difficulty = int(item_difficulty) if item_difficulty not in (None, "") else None
    except (TypeError, ValueError):
        item_difficulty = None
    if item_difficulty not in (1, 2, 3):
        item_difficulty = difficulty

    if errors:
        return None, errors

    question = Question(
        source_id=new_source_id(),
        source_dataset="ai",
        level=material.subject.level,
        subject=material.subject,
        material=material,
        kelas=material.kelas,
        topic=(material.topic or material.title)[:160],
        topic_code=material.topic_code,
        difficulty=item_difficulty,
        difficulty_source="ai" if item_difficulty else "",
        question_text=question_text,
        options=build_options(texts),
        correct_option=correct,
        explanation=str(item.get("explanation") or "").strip(),
        hint=str(item.get("hint") or "").strip(),
        review_status=Question.ReviewStatus.IMPORTED,
        is_active=True,
    )
    try:
        question.full_clean(exclude=["source_id"])
    except ValidationError as exc:
        for key, messages in exc.message_dict.items():
            errors.append(f"{key}: {' '.join(messages)}")
        return None, errors
    return question, []


def _record(material, result: GenerationResult, prompt: str, raw: str, error: str) -> None:
    QuestionGeneration.objects.create(
        material=material,
        provider=result.provider,
        model_name=result.model,
        prompt_summary=prompt[:1000],
        raw_output=(raw or "")[:20000],
        status="success" if result.ok else "error",
        error_message=error,
    )


def generate_questions(
    material: Material,
    *,
    count: int = 5,
    difficulty: int | None = None,
    api_key: str | None = None,
) -> GenerationResult:
    count = max(1, min(int(count), MAX_GENERATED_QUESTIONS))
    result = GenerationResult()
    try:
        provider = GeminiProvider(api_key=api_key) if api_key else get_provider()
    except ProviderUnavailable as exc:
        result.errors.append(str(exc))
        _record(material, result, "", "", str(exc))
        return result

    result.provider = provider.name
    result.model = provider.model
    prompt = _prompt(material, count, difficulty)

    try:
        raw = provider.complete(
            system_prompt=SYSTEM_PROMPT,
            user_prompt=prompt,
            max_tokens=max(settings.AI_MAX_OUTPUT_TOKENS, count * 500),
        )
    except ProviderUnavailable as exc:
        result.errors.append(str(exc))
        _record(material, result, prompt, "", str(exc))
        return result

    items = _parse_json(raw)
    if not items:
        result.errors.append(
            "AI tidak mengembalikan daftar soal yang bisa dibaca. Coba lagi "
            "atau turunkan jumlah soal."
        )
        _record(material, result, prompt, raw, result.errors[0])
        return result

    questions: list[Question] = []
    for index, item in enumerate(items[:count], start=1):
        question, errors = _build_question(item, material, difficulty)
        if errors:
            result.errors.extend(f"Soal {index}: {message}" for message in errors)
        elif question is not None:
            questions.append(question)

    if questions:
        with transaction.atomic():
            Question.objects.bulk_create(questions)
        result.created = len(questions)

    if result.created:
        _record(material, result, prompt, raw, "; ".join(result.errors))
    else:
        if not result.errors:
            result.errors.append("AI tidak menghasilkan soal yang valid.")
        _record(material, result, prompt, raw, "; ".join(result.errors))
    return result
