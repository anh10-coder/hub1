"""Question, catalog, importer & grading contracts for THPT 2025+ format (Pydantic v2).

Sources:
- Pydantic v2 ConfigDict(extra='forbid'): https://docs.pydantic.dev/latest/api/config/#pydantic.config.ConfigDict.extra
- Pydantic v2 validators: https://docs.pydantic.dev/latest/concepts/validators/
"""

from __future__ import annotations

import re
import unicodedata
from decimal import Decimal, InvalidOperation
from pathlib import PurePosixPath
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator

QuestionType = Literal["part1_mcq", "part2_tf4", "part3_short"]
BucketName = Literal["exam-assets", "ambient-media", "raw-uploads", "exports"]

PART1_MCQ_SCORE: float = 0.25
PART3_SHORT_SCORE: float = 0.25

# THPT 2025+ Part II (4 True/False statements) progressive scoring table.
TF4_PROGRESSIVE_SCORES: dict[int, float] = {
    0: 0.0,
    1: 0.1,
    2: 0.25,
    3: 0.5,
    4: 1.0,
}

_SAFE_KEY_RE = re.compile(r"^[A-Za-z0-9][A-Za-z0-9._/-]*$")
_SIGN_DECIMAL_SPACE_RE = re.compile(r"\s*([.,+-])\s*")
_MULTI_SPACE_RE = re.compile(r"\s+")


def score_part2_tf4(expected: list[bool], actual: list[bool | None]) -> float:
    """Return progressive score (0.0 / 0.1 / 0.25 / 0.5 / 1.0) for 4 T/F items."""
    if len(expected) != 4 or len(actual) != 4:
        raise ValueError("part2_tf4 requires exactly 4 statements")
    correct_count = sum(1 for exp, got in zip(expected, actual) if got is not None and got == exp)
    return TF4_PROGRESSIVE_SCORES[correct_count]


def normalize_short_answer(raw: str) -> str:
    """Normalize decimal comma/dot, Unicode minus signs, and whitespace for Part III."""
    cleaned = raw.strip().replace("\u2212", "-").replace("\u2013", "-")
    cleaned = _SIGN_DECIMAL_SPACE_RE.sub(r"\1", cleaned)
    cleaned = _MULTI_SPACE_RE.sub(" ", cleaned)
    return cleaned.replace(",", ".").lower()


def _parse_finite_decimal(value: str) -> Decimal | None:
    try:
        dec = Decimal(value)
    except InvalidOperation:
        return None
    return dec if dec.is_finite() else None


def is_short_answer_correct(
    student_raw: str | None,
    accepted_answers: list[str],
    tolerance: float = 0.0,
) -> bool:
    """Compare a student's short answer against accepted answers with `,`/`.` normalization."""
    if student_raw is None:
        return False
    norm_student = normalize_short_answer(student_raw)
    if not norm_student:
        return False
    student_dec = _parse_finite_decimal(norm_student)
    for candidate in accepted_answers:
        norm_acc = normalize_short_answer(candidate)
        if not norm_acc:
            continue
        acc_dec = _parse_finite_decimal(norm_acc)
        if student_dec is not None and acc_dec is not None:
            if tolerance > 0:
                if abs(float(student_dec) - float(acc_dec)) <= tolerance + 1e-9:
                    return True
            elif student_dec == acc_dec:
                return True
        elif norm_student == norm_acc:
            return True
    return False


def strip_vietnamese_accents(text: str) -> str:
    """Fold Vietnamese diacritics & lowercase for instant accent-insensitive search."""
    decomposed = unicodedata.normalize("NFD", text.replace("đ", "d").replace("Đ", "D"))
    no_marks = "".join(ch for ch in decomposed if unicodedata.category(ch) != "Mn")
    return _MULTI_SPACE_RE.sub(" ", no_marks).strip().lower()


class MediaAssetRef(BaseModel):
    """Pointer to a Supabase Storage object. Stores only bucket + asset_key."""

    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)

    bucket: BucketName
    asset_key: str = Field(min_length=1, max_length=512)

    @field_validator("asset_key")
    @classmethod
    def validate_asset_key(cls, value: str) -> str:
        if "\\" in value or "\x00" in value or "://" in value or "//" in value or value.startswith("/"):
            raise ValueError("Invalid asset_key: path traversal or URL not allowed")
        parts = PurePosixPath(value).parts
        if any(part in ("..", ".", "") for part in parts):
            raise ValueError("Invalid asset_key: relative path segments not allowed")
        if not _SAFE_KEY_RE.match(value):
            raise ValueError("Invalid asset_key characters")
        return value


class QuestionPublicForExam(BaseModel):
    """Exam-safe question payload. STRICTLY contains no answers, hints, or explanations."""

    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)

    id: str = Field(min_length=1, max_length=128)
    subject_id: str = Field(min_length=1, max_length=64)
    question_type: QuestionType
    prompt: str = Field(min_length=1)
    chapter_tag: str = Field(min_length=1, max_length=128)
    media_assets: list[MediaAssetRef] = Field(default_factory=list)

    # Type-specific public display fields (no answer keys)
    options: list[str] | None = None
    statements: list[str] | None = None
    unit: str | None = Field(default=None, max_length=32)

    @model_validator(mode="after")
    def validate_public_shape(self) -> QuestionPublicForExam:
        if self.question_type == "part1_mcq":
            if not self.options or len(self.options) != 4 or any(not o.strip() for o in self.options):
                raise ValueError("part1_mcq requires exactly 4 non-empty options")
            if self.statements is not None:
                raise ValueError("part1_mcq must not define statements")
        elif self.question_type == "part2_tf4":
            if not self.statements or len(self.statements) != 4 or any(not s.strip() for s in self.statements):
                raise ValueError("part2_tf4 requires exactly 4 non-empty statements")
            if self.options is not None:
                raise ValueError("part2_tf4 must not define options")
        elif self.question_type == "part3_short":
            if self.options is not None or self.statements is not None:
                raise ValueError("part3_short must not define options or statements")
        return self


class QuestionFullForStudy(QuestionPublicForExam):
    """Full question model for study mode and server-side grading only."""

    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)

    core_point: str = Field(min_length=1)
    explanation: str = Field(default="")

    # Answer fields — strictly bound to question_type
    correct_index: int | None = Field(default=None, ge=0, le=3)
    correct_flags: list[bool] | None = None
    accepted_answers: list[str] | None = None
    numeric_tolerance: float = Field(default=0.0, ge=0.0)

    @model_validator(mode="after")
    def validate_answer_shape(self) -> QuestionFullForStudy:
        if self.question_type == "part1_mcq":
            if self.correct_index is None:
                raise ValueError("part1_mcq requires correct_index (0..3)")
            if self.correct_flags is not None or self.accepted_answers is not None:
                raise ValueError("part1_mcq must only set correct_index")
        elif self.question_type == "part2_tf4":
            if not self.correct_flags or len(self.correct_flags) != 4:
                raise ValueError("part2_tf4 requires exactly 4 boolean correct_flags")
            if self.correct_index is not None or self.accepted_answers is not None:
                raise ValueError("part2_tf4 must only set correct_flags")
        elif self.question_type == "part3_short":
            if not self.accepted_answers or any(not a.strip() for a in self.accepted_answers):
                raise ValueError("part3_short requires at least one non-empty accepted_answers item")
            if self.correct_index is not None or self.correct_flags is not None:
                raise ValueError("part3_short must only set accepted_answers")
        return self

    def to_public_exam(self) -> QuestionPublicForExam:
        """Project strictly into QuestionPublicForExam, stripping all answers and study notes."""
        return QuestionPublicForExam(
            id=self.id,
            subject_id=self.subject_id,
            question_type=self.question_type,
            prompt=self.prompt,
            chapter_tag=self.chapter_tag,
            media_assets=self.media_assets,
            options=self.options,
            statements=self.statements,
            unit=self.unit,
        )


class SubjectSummary(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)

    slug: str = Field(min_length=1, max_length=64)
    name: str = Field(min_length=1, max_length=128)
    subtitle: str = ""
    icon: str = ""
    accent: str = "#60a5fa"
    question_count: int = Field(default=0, ge=0)
    has_content: bool = False


class StudyQuestionPage(BaseModel):
    model_config = ConfigDict(extra="forbid")

    subject_slug: str
    total: int = Field(ge=0)
    page: int = Field(ge=1)
    page_size: int = Field(ge=1)
    chapters: list[str] = Field(default_factory=list)
    items: list[QuestionFullForStudy] = Field(default_factory=list)


class ImportLineError(BaseModel):
    model_config = ConfigDict(extra="forbid")

    line: int = Field(ge=1)
    message: str = Field(min_length=1)
    snippet: str = ""


class ImportTextRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    subject_id: str = Field(min_length=1, max_length=64)
    default_chapter_tag: str = Field(default="tong-hop", min_length=1, max_length=128)
    raw_text: str = Field(min_length=1)
    id_prefix: str | None = Field(default=None, max_length=64)


class ImportParseResult(BaseModel):
    model_config = ConfigDict(extra="forbid")

    questions: list[QuestionFullForStudy] = Field(default_factory=list)
    errors: list[ImportLineError] = Field(default_factory=list)
