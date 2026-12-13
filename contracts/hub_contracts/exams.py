"""Exam room, attempt, submission, grading, and leaderboard contracts (Pydantic v2).

Source: https://docs.pydantic.dev/latest/concepts/models/
"""

from __future__ import annotations

from datetime import datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, model_validator

from .questions import QuestionPublicForExam, QuestionType

ExamRoomStatus = Literal["draft", "open", "closed"]
AttemptStatus = Literal["in_progress", "submitted", "graded"]


class ExamMatrix(BaseModel):
    model_config = ConfigDict(extra="forbid")

    part1_mcq: int = Field(default=0, ge=0, le=100)
    part2_tf4: int = Field(default=0, ge=0, le=50)
    part3_short: int = Field(default=0, ge=0, le=50)

    @model_validator(mode="after")
    def require_at_least_one(self) -> ExamMatrix:
        if self.part1_mcq + self.part2_tf4 + self.part3_short < 1:
            raise ValueError("Exam matrix must include at least 1 question")
        return self


class ExamRoomCreateRequest(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)

    subject_id: str = Field(min_length=1, max_length=64)
    title: str = Field(min_length=1, max_length=200)
    duration_minutes: int = Field(ge=1, le=300)
    matrix: ExamMatrix
    chapter_tag: str | None = Field(default=None, max_length=128)


class ExamRoom(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)

    id: str = Field(min_length=1, max_length=128)
    code: str = Field(min_length=4, max_length=32)
    title: str = Field(min_length=1, max_length=200)
    subject_id: str = Field(min_length=1, max_length=64)
    duration_minutes: int = Field(ge=1, le=300)
    status: ExamRoomStatus = "draft"
    starts_at: datetime | None = None
    ends_at: datetime | None = None
    question_ids: list[str] = Field(min_length=1)
    shuffle_questions: bool = False
    matrix: ExamMatrix | None = None

    @model_validator(mode="after")
    def validate_window(self) -> ExamRoom:
        if self.starts_at and self.ends_at and self.ends_at <= self.starts_at:
            raise ValueError("ends_at must be later than starts_at")
        return self


class ExamAttempt(BaseModel):
    model_config = ConfigDict(extra="forbid")

    id: str = Field(min_length=1, max_length=128)
    room_id: str = Field(min_length=1, max_length=128)
    student_id: str = Field(min_length=1, max_length=128)
    status: AttemptStatus = "in_progress"
    started_at: datetime
    submitted_at: datetime | None = None
    score: float | None = Field(default=None, ge=0.0)


class ExamJoinRequest(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)

    student_name: str = Field(min_length=1, max_length=80)
    device_session_id: str = Field(min_length=4, max_length=128)


class ExamJoinResponse(BaseModel):
    """Live exam payload returned on /join. STRICTLY uses QuestionPublicForExam."""

    model_config = ConfigDict(extra="forbid")

    attempt_id: str
    room_code: str
    title: str
    subject_id: str
    student_name: str
    started_at: datetime
    server_ends_at: datetime
    server_now: datetime
    questions: list[QuestionPublicForExam]


class TelemetryRequest(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)

    tab_switches_delta: int = Field(default=1, ge=1, le=50)
    device_session_id: str | None = Field(default=None, max_length=128)


class TelemetryResponse(BaseModel):
    model_config = ConfigDict(extra="forbid")

    attempt_id: str
    tab_switch_count: int = Field(ge=0)


class AnswerPayload(BaseModel):
    model_config = ConfigDict(extra="forbid")

    question_id: str = Field(min_length=1, max_length=128)
    question_type: QuestionType
    selected_index: int | None = Field(default=None, ge=0, le=3)
    tf4_answers: list[bool | None] | None = None
    short_answer: str | None = Field(default=None, max_length=128)

    @model_validator(mode="after")
    def validate_payload(self) -> AnswerPayload:
        if self.question_type == "part1_mcq":
            if self.tf4_answers is not None or self.short_answer is not None:
                raise ValueError("part1_mcq answer must only set selected_index")
        elif self.question_type == "part2_tf4":
            if self.tf4_answers is not None and len(self.tf4_answers) != 4:
                raise ValueError("part2_tf4 answer must have exactly 4 entries")
            if self.selected_index is not None or self.short_answer is not None:
                raise ValueError("part2_tf4 answer must only set tf4_answers")
        elif self.question_type == "part3_short":
            if self.selected_index is not None or self.tf4_answers is not None:
                raise ValueError("part3_short answer must only set short_answer")
        return self


class ExamSubmission(BaseModel):
    model_config = ConfigDict(extra="forbid")

    attempt_id: str = Field(min_length=1, max_length=128)
    room_id: str = Field(min_length=1, max_length=128)
    student_id: str = Field(min_length=1, max_length=128)
    answers: list[AnswerPayload] = Field(default_factory=list)
    submitted_at: datetime


class ExamSubmitRequest(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)

    device_session_id: str | None = Field(default=None, min_length=4, max_length=128)
    answers: list[AnswerPayload] = Field(default_factory=list)


class GradedQuestionDetail(BaseModel):
    model_config = ConfigDict(extra="forbid")

    question_id: str
    question_type: QuestionType
    chapter_tag: str
    is_correct: bool
    earned_score: float = Field(ge=0.0)
    max_score: float = Field(ge=0.0)
    core_point: str
    explanation: str
    correct_display_index: int | None = None
    correct_display_flags: list[bool] | None = None
    accepted_answers: list[str] | None = None


class ExamSubmitResponse(BaseModel):
    model_config = ConfigDict(extra="forbid")

    attempt_id: str
    room_code: str
    student_name: str
    score: float = Field(ge=0.0)
    max_score: float = Field(ge=0.0)
    submitted_at: datetime
    duration_seconds: int = Field(ge=0)
    tab_switch_count: int = Field(ge=0)
    details: list[GradedQuestionDetail]


class LeaderboardEntry(BaseModel):
    model_config = ConfigDict(extra="forbid")

    rank: int = Field(ge=1)
    student_name: str
    score: float = Field(ge=0.0)
    max_score: float = Field(ge=0.0)
    duration_seconds: int = Field(ge=0)
    tab_switch_count: int = Field(ge=0)
    submitted_at: datetime


class TopWrongQuestion(BaseModel):
    model_config = ConfigDict(extra="forbid")

    question_id: str
    question_type: QuestionType
    chapter_tag: str
    prompt: str
    wrong_count: int = Field(ge=1)
    attempt_count: int = Field(ge=1)
    wrong_rate: float = Field(ge=0.0, le=1.0)


class RoomLeaderboardResponse(BaseModel):
    model_config = ConfigDict(extra="forbid")

    room_code: str
    title: str
    subject_id: str
    room_status: ExamRoomStatus = "open"
    poll_interval_seconds: int = Field(ge=1)
    total_submitted: int = Field(ge=0)
    leaderboard: list[LeaderboardEntry] = Field(default_factory=list)
    top_wrong_questions: list[TopWrongQuestion] = Field(default_factory=list)
