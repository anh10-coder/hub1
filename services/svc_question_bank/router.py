"""Question bank service router: study queries & Studio 2FA-protected CRUD.

Sources:
- FastAPI Query & Cookie parameters: https://fastapi.tiangolo.com/tutorial/cookie-params/
- Psycopg 3 Jsonb adaptation: https://www.psycopg.org/psycopg3/docs/basic/adapt.html#json-adaptation
"""

from __future__ import annotations

import hashlib
import json
import os
import time
from typing import Annotated

from fastapi import APIRouter, HTTPException, Query, Request, Response, status
from psycopg.rows import dict_row
from psycopg.types.json import Jsonb

from contracts.hub_contracts import (
    STUDIO_COOKIE_NAME,
    MediaAssetRef,
    QuestionFullForStudy,
    QuestionType,
    StudyQuestionPage,
    strip_vietnamese_accents,
    verify_studio_jwt,
)
from databases.connection import get_connection

router = APIRouter(prefix="/api", tags=["question-bank"])

# shortcut: in-memory per-subject TTL cache for V1 Vercel serverless;
# move to Vercel Runtime Cache / Redis when question banks scale across multiple workers.
_BANK_CACHE: dict[str, tuple[int, float, list[QuestionFullForStudy]]] = {}
_CACHE_CONTROL = "public, max-age=60, stale-while-revalidate=300"


def invalidate_question_bank_cache(subject_slug: str | None = None) -> None:
    if subject_slug is None:
        _BANK_CACHE.clear()
    else:
        _BANK_CACHE.pop(subject_slug, None)


def _cache_ttl() -> float:
    try:
        return max(0.0, float(os.getenv("API_TTL_CACHE_SECONDS", "60")))
    except ValueError:
        return 60.0


def _get_cached_subject_questions(subject_slug: str) -> list[QuestionFullForStudy]:
    now = time.monotonic()
    ttl = _cache_ttl()
    loader_id = id(_load_subject_questions)
    hit = _BANK_CACHE.get(subject_slug)
    if ttl > 0 and hit is not None and hit[0] == loader_id and now < hit[1]:
        return hit[2]
    data = _load_subject_questions(subject_slug)
    if ttl > 0:
        _BANK_CACHE[subject_slug] = (loader_id, now + ttl, data)
    return data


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


def _delete_question_in_db(question_id: str) -> bool:
    with get_connection("content") as conn:
        with conn.cursor() as cur:
            cur.execute("DELETE FROM content.questions WHERE id = %s", (question_id,))
            deleted = cur.rowcount > 0
        conn.commit()
    return deleted


def _require_studio_session(request: Request) -> None:
    if not verify_studio_jwt(request.cookies.get(STUDIO_COOKIE_NAME)):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Studio 2FA session required",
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
    request: Request,
    response: Response,
    chapter: str | None = None,
    question_type: QuestionType | None = None,
    q: str | None = None,
    page: Annotated[int, Query(ge=1)] = 1,
    page_size: Annotated[int, Query(ge=1, le=500)] = 20,
) -> StudyQuestionPage | Response:
    # shortcut: in-memory Vietnamese accent-folded search handles <5,000 questions/subject in <2ms;
    # switch to PostgreSQL unaccent + GIN trigram index if any subject bank exceeds 5,000 questions.
    all_questions = _get_cached_subject_questions(subject_slug)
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
    payload = StudyQuestionPage(
        subject_slug=subject_slug,
        total=len(filtered),
        page=page,
        page_size=page_size,
        chapters=chapters,
        items=filtered[start : start + page_size],
    )
    digest = hashlib.sha256(
        json.dumps(payload.model_dump(), sort_keys=True, separators=(",", ":")).encode("utf-8")
    ).hexdigest()[:16]
    etag = f'W/"{digest}"'
    response.headers["Cache-Control"] = _CACHE_CONTROL
    response.headers["ETag"] = etag
    if request.headers.get("if-none-match") == etag:
        return Response(status_code=status.HTTP_304_NOT_MODIFIED, headers={"ETag": etag, "Cache-Control": _CACHE_CONTROL})
    return payload


@router.post("/admin/questions", response_model=QuestionFullForStudy, status_code=status.HTTP_200_OK)
def upsert_admin_question(
    question: QuestionFullForStudy,
    request: Request,
) -> QuestionFullForStudy:
    _require_studio_session(request)
    saved = _upsert_question_in_db(question)
    invalidate_question_bank_cache(question.subject_id)
    return saved


@router.patch("/admin/questions/{question_id}", response_model=QuestionFullForStudy, status_code=status.HTTP_200_OK)
def patch_admin_question(
    question_id: str,
    question: QuestionFullForStudy,
    request: Request,
) -> QuestionFullForStudy:
    _require_studio_session(request)
    if question.id != question_id:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="question_id mismatch")
    saved = _upsert_question_in_db(question)
    invalidate_question_bank_cache(question.subject_id)
    return saved


@router.delete("/admin/questions/{question_id}", status_code=status.HTTP_200_OK)
def delete_admin_question(question_id: str, request: Request) -> dict[str, object]:
    _require_studio_session(request)
    deleted = _delete_question_in_db(question_id)
    if not deleted:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Question not found")
    invalidate_question_bank_cache()
    return {"deleted": True, "id": question_id}
