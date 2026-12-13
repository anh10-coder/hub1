"""Learning progress, 4-subject combo, wrong-bank, and device sync contracts (Pydantic v2)."""

from __future__ import annotations

from datetime import datetime

from pydantic import BaseModel, ConfigDict, Field, field_validator


class WrongBankItem(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)

    id: str = Field(min_length=1, max_length=128)
    student_id: str = Field(min_length=1, max_length=128)
    subject_id: str = Field(min_length=1, max_length=64)
    question_id: str = Field(min_length=1, max_length=128)
    chapter_tag: str = Field(min_length=1, max_length=128)
    wrong_count: int = Field(default=1, ge=1)
    consecutive_correct: int = Field(default=0, ge=0)
    mastered: bool = False
    last_wrong_at: datetime
    next_review_at: datetime | None = None


class SubjectComboPayload(BaseModel):
    """4 graduation exam subjects selected by the student."""

    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)

    device_session_id: str = Field(min_length=4, max_length=128)
    subject_ids: list[str] = Field(min_length=4, max_length=4)

    @field_validator("subject_ids")
    @classmethod
    def ensure_four_distinct_subjects(cls, value: list[str]) -> list[str]:
        cleaned = [s.strip() for s in value if s.strip()]
        if len(cleaned) != 4 or len(set(cleaned)) != 4:
            raise ValueError("Combo must contain exactly 4 distinct subject IDs")
        return cleaned


class PracticeOutcome(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)

    question_id: str = Field(min_length=1, max_length=128)
    chapter_tag: str = Field(min_length=1, max_length=128)
    is_correct: bool


class RecordOutcomesRequest(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)

    device_session_id: str = Field(min_length=4, max_length=128)
    subject_id: str = Field(min_length=1, max_length=64)
    outcomes: list[PracticeOutcome] = Field(min_length=1)


class TransferCodeCreateRequest(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)

    device_session_id: str = Field(min_length=4, max_length=128)


class TransferCodeResponse(BaseModel):
    model_config = ConfigDict(extra="forbid")

    code: str = Field(min_length=6, max_length=6)
    expires_at: datetime


class TransferCodeClaimRequest(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)

    code: str = Field(min_length=6, max_length=6)
    target_device_session_id: str = Field(min_length=4, max_length=128)


class TransferCodeClaimResponse(BaseModel):
    model_config = ConfigDict(extra="forbid")

    device_session_id: str
    combo_subjects: list[str]
    synced_wrong_items: int = Field(ge=0)
