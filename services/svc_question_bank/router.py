"""Question bank service router: study queries & ADMIN_SECRET-protected upsert.

Sources:
- FastAPI Query & Header parameters: https://fastapi.tiangolo.com/tutorial/header-params/
- Psycopg 3 Jsonb adaptation: https://www.psycopg.org/psycopg3/docs/basic/adapt.html#json-adaptation
"""

from __future__ import annotations

import hmac
import os
from typing import Annotated

from fastapi import APIRouter, Header, HTTPException, Query, status
from psycopg.rows import dict_row
from psycopg.types.json import Jsonb

from contracts.hub_contracts import (
    MediaAssetRef,
    QuestionFullForStudy,
    QuestionType,
    StudyQuestionPage,
    strip_vietnamese_accents,
)
from databases.connection import get_connection

router = APIRouter(prefix="/api", tags=["question-bank"])


def row_to_study_question(row: dict[str, object]) -> QuestionFullForStudy:
    pub = dict(row.get("public_payload") or {})  # type: ignore[arg-type]
    ans = dict(row.get("answer_payload") or {})  # type: ignore[arg-type]
    raw_media = list(row.get("media_assets") or [])  # type: ignore[arg-type]
    return QuestionFullForStudy(
        id=str(row["id"]),
        subject_id=str(row["subject_id"]),
        question_type=row["question_type"],  # type: ignore[arg-type]
        chapter_tag=str(row["chapter_tag"]),
        prompt=str(row["prompt"]),
        media_assets=[MediaAssetRef.model_validate(m) for m in raw_media],
        options=pub.get("options"),
        statements=pub.get("statements"),
        unit=pub.get("unit"),
        core_point=str(row["core_point"]),
        explanation=str(row.get("explanation") or ""),
        correct_index=ans.get("correct_index"),
        correct_flags=ans.get("correct_flags"),
        accepted_answers=ans.get("accepted_answers"),
        numeric_tolerance=float(ans.get("numeric_tolerance", 0.0)),
    )


def _load_subject_questions(subject_slug: str) -> list[QuestionFullForStudy]:
    sql_query = """
        SELECT id, subject_id, question_type, chapter_tag, prompt,
               public_payload, answer_payload, core_point, explanation, media_assets
        FROM content.questions
        WHERE subject_id = %s AND is_published = TRUE
        ORDER BY id ASC
    """
    with get_connection("content") as conn, conn.cursor(row_factory=dict_row) as cur:
        cur.execute(sql_query, (subject_slug,))
        return [row_to_study_question(r) for r in cur.fetchall()]


def _upsert_question_in_db(question: QuestionFullForStudy) -> QuestionFullForStudy:
    public_payload: dict[str, object] = {}
    if question.options is not None:
        public_payload["options"] = question.options
    if question.statements is not None:
        public_payload["statements"] = question.statements
    if question.unit is not None:
        public_payload["unit"] = question.unit

    answer_payload: dict[str, object] = {"numeric_tolerance": question.numeric_tolerance}
    if question.correct_index is not None:
        answer_payload["correct_index"] = question.correct_index
    if question.correct_flags is not None:
        answer_payload["correct_flags"] = question.correct_flags
    if question.accepted_answers is not None:
        answer_payload["accepted_answers"] = question.accepted_answers

    media_json = [m.model_dump() for m in question.media_assets]

    upsert_sql = """
        INSERT INTO content.questions (
            id, subject_id, question_type, chapter_tag, prompt,
            public_payload, answer_payload, core_point, explanation, media_assets, is_published, updated_at
        )
        VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s, TRUE, NOW())
        ON CONFLICT (id) DO UPDATE SET
            subject_id = EXCLUDED.subject_id,
            question_type = EXCLUDED.question_type,
            chapter_tag = EXCLUDED.chapter_tag,
            prompt = EXCLUDED.prompt,
            public_payload = EXCLUDED.public_payload,
            answer_payload = EXCLUDED.answer_payload,
            core_point = EXCLUDED.core_point,
            explanation = EXCLUDED.explanation,
            media_assets = EXCLUDED.media_assets,
            is_published = TRUE,
            updated_at = NOW()
    """
    with get_connection("content") as conn, conn.cursor() as cur:
        cur.execute("SELECT 1 FROM content.subjects WHERE id = %s", (question.subject_id,))
        if cur.fetchone() is None:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail=f"Subject '{question.subject_id}' does not exist",
            )
        cur.execute(
            upsert_sql,
            (
                question.id,
                question.subject_id,
                question.question_type,
                question.chapter_tag,
                question.prompt,
                Jsonb(public_payload),
                Jsonb(answer_payload),
                question.core_point,
                question.explanation,
                Jsonb(media_json),
            ),
        )
        conn.commit()
    return question


def _verify_admin_secret(
    x_admin_secret: str | None,
    authorization: str | None,
) -> None:
    expected = os.getenv("ADMIN_SECRET", "").strip()
    if not expected:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="ADMIN_SECRET is not configured on server",
        )
    candidate = (x_admin_secret or "").strip()
    if not candidate and authorization and authorization.lower().startswith("bearer "):
        candidate = authorization[7:].strip()
    if not candidate or not hmac.compare_digest(candidate.encode("utf-8"), expected.encode("utf-8")):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid or missing ADMIN_SECRET",
        )


def _matches_vietnamese_query(question: QuestionFullForStudy, folded_query: str) -> bool:
    haystack_parts = [question.prompt, question.chapter_tag, question.core_point, question.explanation]
    if question.options:
        haystack_parts.extend(question.options)
    if question.statements:
        haystack_parts.extend(question.statements)
    folded_haystack = strip_vietnamese_accents(" ".join(haystack_parts))
    return all(token in folded_haystack for token in folded_query.split())


@router.get("/study/{subject_slug}/questions", response_model=StudyQuestionPage)
def list_study_questions(
    subject_slug: str,
    chapter: str | None = None,
    question_type: QuestionType | None = None,
    q: str | None = None,
    page: Annotated[int, Query(ge=1)] = 1,
    page_size: Annotated[int, Query(ge=1, le=500)] = 20,
) -> StudyQuestionPage:
    # shortcut: in-memory Vietnamese accent-folded search handles <5,000 questions/subject in <2ms;
    # switch to PostgreSQL unaccent + GIN trigram index if any subject bank exceeds 5,000 questions.
    all_questions = _load_subject_questions(subject_slug)
    chapters = list(dict.fromkeys(item.chapter_tag for item in all_questions))

    filtered = all_questions
    if chapter:
        filtered = [item for item in filtered if item.chapter_tag == chapter]
    if question_type:
        filtered = [item for item in filtered if item.question_type == question_type]
    if q and q.strip():
        folded = strip_vietnamese_accents(q)
        if folded:
            filtered = [item for item in filtered if _matches_vietnamese_query(item, folded)]

    start = (page - 1) * page_size
    return StudyQuestionPage(
        subject_slug=subject_slug,
        total=len(filtered),
        page=page,
        page_size=page_size,
        chapters=chapters,
        items=filtered[start : start + page_size],
    )


@router.post("/admin/questions", response_model=QuestionFullForStudy, status_code=status.HTTP_200_OK)
def upsert_admin_question(
    question: QuestionFullForStudy,
    x_admin_secret: Annotated[str | None, Header(alias="X-Admin-Secret")] = None,
    authorization: Annotated[str | None, Header(alias="Authorization")] = None,
) -> QuestionFullForStudy:
    _verify_admin_secret(x_admin_secret, authorization)
    return _upsert_question_in_db(question)
