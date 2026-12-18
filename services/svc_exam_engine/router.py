"""Exam engine router: rooms, per-student shuffle, telemetry, server-clock grading, and leaderboard.

Sources:
- FastAPI Request & HTTPException: https://fastapi.tiangolo.com/tutorial/handling-errors/
- HTTPX ASGITransport: https://www.python-httpx.org/async/#calling-into-python-web-apps
"""

from __future__ import annotations

import os
import random
import secrets
import uuid
from datetime import datetime, timedelta, timezone

import httpx
from fastapi import APIRouter, HTTPException, Request, status
from psycopg.rows import dict_row
from psycopg.types.json import Jsonb

from contracts.hub_contracts import (
    PART1_MCQ_SCORE,
    PART3_SHORT_SCORE,
    STUDIO_COOKIE_NAME,
    AnswerPayload,
    ExamJoinRequest,
    ExamJoinResponse,
    ExamMatrix,
    ExamRoom,
    ExamRoomCreateRequest,
    ExamSubmitRequest,
    ExamSubmitResponse,
    GradedQuestionDetail,
    LeaderboardEntry,
    PracticeOutcome,
    QuestionFullForStudy,
    QuestionPublicForExam,
    RecordOutcomesRequest,
    RoomLeaderboardResponse,
    StudyQuestionPage,
    TelemetryRequest,
    TelemetryResponse,
    TopWrongQuestion,
    is_short_answer_correct,
    score_part2_tf4,
    verify_studio_jwt,
)
from databases.connection import get_connection

router = APIRouter(prefix="/api", tags=["exam-engine"])

# shortcut: dùng polling cho Vercel Serverless (3-5s HTTP polling thay WebSocket);
# nâng cấp sang WebSocket server riêng hoặc Supabase Realtime khi số phòng thi đồng thời lớn.
POLL_INTERVAL_SECONDS = 3
LATE_SUBMISSION_GRACE_SECONDS = 5
_ROOM_CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"


def _utc_now() -> datetime:
    return datetime.now(timezone.utc)


def _ensure_utc(dt: datetime) -> datetime:
    return dt.replace(tzinfo=timezone.utc) if dt.tzinfo is None else dt.astimezone(timezone.utc)


def generate_room_code() -> str:
    return "".join(secrets.choice(_ROOM_CODE_ALPHABET) for _ in range(6))


def sample_questions_by_matrix(
    pool: list[QuestionFullForStudy],
    matrix: ExamMatrix,
    rng: random.Random | None = None,
) -> list[QuestionFullForStudy]:
    picker = rng or random.SystemRandom()
    by_type: dict[str, list[QuestionFullForStudy]] = {
        "part1_mcq": [],
        "part2_tf4": [],
        "part3_short": [],
    }
    for q in pool:
        by_type[q.question_type].append(q)

    selected: list[QuestionFullForStudy] = []
    for q_type, needed in (
        ("part1_mcq", matrix.part1_mcq),
        ("part2_tf4", matrix.part2_tf4),
        ("part3_short", matrix.part3_short),
    ):
        available = by_type[q_type]
        if len(available) < needed:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
                detail=f"Not enough {q_type} questions: requested {needed}, available {len(available)}",
            )
        if needed > 0:
            selected.extend(picker.sample(available, needed))
    return selected


def build_student_exam_view(
    snapshot: list[QuestionFullForStudy],
    seed: str,
) -> tuple[list[QuestionPublicForExam], dict[str, object]]:
    """Deterministically shuffle questions (per part) and choices per student, stripping all answers."""
    rng = random.Random(seed)
    mcq_perm: dict[str, list[int]] = {}
    tf4_perm: dict[str, list[int]] = {}
    ordered_questions: list[QuestionPublicForExam] = []
    question_order: list[str] = []

    for part in ("part1_mcq", "part2_tf4", "part3_short"):
        part_items = [q for q in snapshot if q.question_type == part]
        rng.shuffle(part_items)
        for q in part_items:
            question_order.append(q.id)
            if q.question_type == "part1_mcq" and q.options is not None:
                perm = [0, 1, 2, 3]
                rng.shuffle(perm)
                mcq_perm[q.id] = perm
                shuffled_opts = [q.options[i] for i in perm]
                ordered_questions.append(
                    QuestionPublicForExam(
                        id=q.id,
                        subject_id=q.subject_id,
                        question_type=q.question_type,
                        prompt=q.prompt,
                        chapter_tag=q.chapter_tag,
                        media_assets=q.media_assets,
                        options=shuffled_opts,
                    )
                )
            elif q.question_type == "part2_tf4" and q.statements is not None:
                perm = [0, 1, 2, 3]
                rng.shuffle(perm)
                tf4_perm[q.id] = perm
                shuffled_stmts = [q.statements[i] for i in perm]
                ordered_questions.append(
                    QuestionPublicForExam(
                        id=q.id,
                        subject_id=q.subject_id,
                        question_type=q.question_type,
                        prompt=q.prompt,
                        chapter_tag=q.chapter_tag,
                        media_assets=q.media_assets,
                        statements=shuffled_stmts,
                    )
                )
            else:
                ordered_questions.append(q.to_public_exam())

    shuffle_map: dict[str, object] = {
        "question_order": question_order,
        "mcq_perm": mcq_perm,
        "tf4_perm": tf4_perm,
    }
    return ordered_questions, shuffle_map


def grade_exam_answers(
    snapshot: list[QuestionFullForStudy],
    shuffle_map: dict[str, object],
    answers: list[AnswerPayload],
) -> tuple[float, float, list[GradedQuestionDetail]]:
    """Grade all questions in the student's shuffled view against server answer keys."""
    by_id = {q.id: q for q in snapshot}
    submitted_by_id = {a.question_id: a for a in answers}
    order: list[str] = list(shuffle_map.get("question_order") or [q.id for q in snapshot])  # type: ignore[arg-type]
    mcq_perm_map: dict[str, list[int]] = dict(shuffle_map.get("mcq_perm") or {})  # type: ignore[arg-type]
    tf4_perm_map: dict[str, list[int]] = dict(shuffle_map.get("tf4_perm") or {})  # type: ignore[arg-type]

    details: list[GradedQuestionDetail] = []
    for qid in order:
        q = by_id.get(qid)
        if q is None:
            continue
        ans = submitted_by_id.get(qid)

        if q.question_type == "part1_mcq":
            assert q.correct_index is not None
            perm = mcq_perm_map.get(qid, [0, 1, 2, 3])
            correct_disp_idx = perm.index(q.correct_index)
            got_idx = ans.selected_index if (ans and ans.question_type == "part1_mcq") else None
            ok = got_idx is not None and got_idx == correct_disp_idx
            earned = PART1_MCQ_SCORE if ok else 0.0
            details.append(
                GradedQuestionDetail(
                    question_id=qid,
                    question_type="part1_mcq",
                    chapter_tag=q.chapter_tag,
                    is_correct=ok,
                    earned_score=earned,
                    max_score=PART1_MCQ_SCORE,
                    core_point=q.core_point,
                    explanation=q.explanation,
                    correct_display_index=correct_disp_idx,
                )
            )
        elif q.question_type == "part2_tf4":
            assert q.correct_flags is not None
            perm = tf4_perm_map.get(qid, [0, 1, 2, 3])
            expected_flags = [q.correct_flags[i] for i in perm]
            got_flags: list[bool | None] = (
                ans.tf4_answers
                if (ans and ans.question_type == "part2_tf4" and ans.tf4_answers is not None)
                else [None, None, None, None]
            )
            earned = score_part2_tf4(expected_flags, got_flags)
            details.append(
                GradedQuestionDetail(
                    question_id=qid,
                    question_type="part2_tf4",
                    chapter_tag=q.chapter_tag,
                    is_correct=(earned == 1.0),
                    earned_score=earned,
                    max_score=1.0,
                    core_point=q.core_point,
                    explanation=q.explanation,
                    correct_display_flags=expected_flags,
                )
            )
        else:
            assert q.accepted_answers is not None
            raw_short = ans.short_answer if (ans and ans.question_type == "part3_short") else None
            ok = is_short_answer_correct(raw_short, q.accepted_answers, q.numeric_tolerance)
            earned = PART3_SHORT_SCORE if ok else 0.0
            details.append(
                GradedQuestionDetail(
                    question_id=qid,
                    question_type="part3_short",
                    chapter_tag=q.chapter_tag,
                    is_correct=ok,
                    earned_score=earned,
                    max_score=PART3_SHORT_SCORE,
                    core_point=q.core_point,
                    explanation=q.explanation,
                    accepted_answers=q.accepted_answers,
                )
            )

    total = round(sum(d.earned_score for d in details), 2)
    max_total = round(sum(d.max_score for d in details), 2)
    return total, max_total, details


def _internal_http_client(request: Request) -> httpx.AsyncClient:
    # shortcut: V1 gọi HTTP nội bộ giữa các svc_* qua ASGITransport chung trên Vercel Serverless;
    # khi tách microservice độc lập chỉ cần đặt biến INTERNAL_API_URL mà không cần import chéo.
    external_url = os.getenv("INTERNAL_API_URL", "").strip()
    if external_url:
        return httpx.AsyncClient(base_url=external_url.rstrip("/"), timeout=10.0)
    return httpx.AsyncClient(
        transport=httpx.ASGITransport(app=request.app),
        base_url="http://internal",
    )


async def _fetch_question_pool(
    request: Request,
    subject_id: str,
    chapter_tag: str | None,
) -> list[QuestionFullForStudy]:
    params: dict[str, object] = {"page": 1, "page_size": 500}
    if chapter_tag:
        params["chapter"] = chapter_tag
    async with _internal_http_client(request) as client:
        res = await client.get(f"/api/study/{subject_id}/questions", params=params)
    if res.status_code != 200:
        raise HTTPException(status_code=res.status_code, detail="Failed to load question pool")
    page = StudyQuestionPage.model_validate(res.json())
    return page.items


async def _push_outcomes_to_learning(
    request: Request,
    device_session_id: str,
    subject_id: str,
    details: list[GradedQuestionDetail],
) -> None:
    if not details:
        return
    payload = RecordOutcomesRequest(
        device_session_id=device_session_id,
        subject_id=subject_id,
        outcomes=[
            PracticeOutcome(
                question_id=d.question_id,
                chapter_tag=d.chapter_tag,
                is_correct=d.is_correct,
            )
            for d in details
        ],
    )
    async with _internal_http_client(request) as client:
        await client.post("/api/progress/outcomes", json=payload.model_dump())


def _insert_room_db(
    req: ExamRoomCreateRequest,
    selected: list[QuestionFullForStudy],
) -> ExamRoom:
    room_id = f"room-{uuid.uuid4().hex[:12]}"
    snapshot_json = [q.model_dump() for q in selected]
    q_ids = [q.id for q in selected]

    with get_connection("exam") as conn, conn.cursor() as cur:
        code = ""
        for _ in range(5):
            candidate = generate_room_code()
            cur.execute("SELECT 1 FROM exam.rooms WHERE code = %s", (candidate,))
            if cur.fetchone() is None:
                code = candidate
                break
        if not code:
            raise HTTPException(status_code=500, detail="Could not allocate unique room code")

        cur.execute(
            """
            INSERT INTO exam.rooms (
                id, code, title, subject_id, duration_minutes, status,
                matrix, question_ids, questions_snapshot, shuffle_questions
            )
            VALUES (%s, %s, %s, %s, %s, 'open', %s, %s, %s, TRUE)
            """,
            (
                room_id,
                code,
                req.title,
                req.subject_id,
                req.duration_minutes,
                Jsonb(req.matrix.model_dump()),
                Jsonb(q_ids),
                Jsonb(snapshot_json),
            ),
        )
        conn.commit()

    return ExamRoom(
        id=room_id,
        code=code,
        title=req.title,
        subject_id=req.subject_id,
        duration_minutes=req.duration_minutes,
        status="open",
        question_ids=q_ids,
        shuffle_questions=True,
        matrix=req.matrix,
    )


def _join_room_db(code: str, req: ExamJoinRequest, now: datetime) -> ExamJoinResponse:
    clean_code = code.strip().upper()
    with get_connection("exam") as conn, conn.cursor(row_factory=dict_row) as cur:
        cur.execute(
            """
            SELECT id, code, title, subject_id, duration_minutes, status, questions_snapshot
            FROM exam.rooms
            WHERE code = %s
            """,
            (clean_code,),
        )
        room = cur.fetchone()
        if room is None:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Exam room not found")
        if room["status"] != "open":
            raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Exam room is not open")

        snapshot = [QuestionFullForStudy.model_validate(q) for q in room["questions_snapshot"]]

        cur.execute(
            """
            SELECT id, student_name, status, started_at, server_ends_at
            FROM exam.attempts
            WHERE room_id = %s AND student_id = %s
            """,
            (room["id"], req.device_session_id),
        )
        existing = cur.fetchone()
        if existing is not None:
            if existing["status"] != "in_progress":
                raise HTTPException(
                    status_code=status.HTTP_409_CONFLICT,
                    detail="Attempt already submitted for this device",
                )
            attempt_id = str(existing["id"])
            started_at = _ensure_utc(existing["started_at"])
            server_ends_at = _ensure_utc(existing["server_ends_at"])
            student_name = str(existing["student_name"])
            public_questions, _ = build_student_exam_view(
                snapshot, seed=f"{attempt_id}:{req.device_session_id}"
            )
        else:
            attempt_id = f"att-{uuid.uuid4().hex[:12]}"
            started_at = now
            server_ends_at = now + timedelta(minutes=int(room["duration_minutes"]))
            student_name = req.student_name
            public_questions, shuffle_map = build_student_exam_view(
                snapshot, seed=f"{attempt_id}:{req.device_session_id}"
            )
            cur.execute(
                """
                INSERT INTO exam.attempts (
                    id, room_id, student_id, student_name, status,
                    started_at, server_ends_at, shuffle_map
                )
                VALUES (%s, %s, %s, %s, 'in_progress', %s, %s, %s)
                """,
                (
                    attempt_id,
                    room["id"],
                    req.device_session_id,
                    student_name,
                    started_at,
                    server_ends_at,
                    Jsonb(shuffle_map),
                ),
            )
            conn.commit()

    return ExamJoinResponse(
        attempt_id=attempt_id,
        room_code=str(room["code"]),
        title=str(room["title"]),
        subject_id=str(room["subject_id"]),
        student_name=student_name,
        started_at=started_at,
        server_ends_at=server_ends_at,
        server_now=now,
        questions=public_questions,
    )


def _record_telemetry_db(attempt_id: str, req: TelemetryRequest) -> TelemetryResponse:
    with get_connection("exam") as conn, conn.cursor(row_factory=dict_row) as cur:
        cur.execute(
            "SELECT student_id, status, tab_switch_count FROM exam.attempts WHERE id = %s FOR UPDATE",
            (attempt_id,),
        )
        att = cur.fetchone()
        if att is None:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Attempt not found")
        if req.device_session_id and req.device_session_id != att["student_id"]:
            raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Device session mismatch")
        if att["status"] != "in_progress":
            return TelemetryResponse(attempt_id=attempt_id, tab_switch_count=int(att["tab_switch_count"]))

        new_count = int(att["tab_switch_count"]) + req.tab_switches_delta
        cur.execute(
            "UPDATE exam.attempts SET tab_switch_count = %s WHERE id = %s",
            (new_count, attempt_id),
        )
        conn.commit()
    return TelemetryResponse(attempt_id=attempt_id, tab_switch_count=new_count)


def _submit_attempt_db(
    attempt_id: str,
    req: ExamSubmitRequest,
    now: datetime,
) -> tuple[ExamSubmitResponse, str, str]:
    """Atomically validate deadline & duplicate guard, grade, persist submission, return (resp, student_id, subject_id)."""
    with get_connection("exam") as conn, conn.cursor(row_factory=dict_row) as cur:
        cur.execute(
            """
            SELECT a.id, a.room_id, a.student_id, a.student_name, a.status,
                   a.started_at, a.server_ends_at, a.tab_switch_count, a.shuffle_map,
                   r.code AS room_code, r.subject_id, r.questions_snapshot
            FROM exam.attempts a
            JOIN exam.rooms r ON r.id = a.room_id
            WHERE a.id = %s
            FOR UPDATE
            """,
            (attempt_id,),
        )
        row = cur.fetchone()
        if row is None:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Attempt not found")
        if req.device_session_id and req.device_session_id != row["student_id"]:
            raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Device session mismatch")
        if row["status"] != "in_progress":
            raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="Attempt already submitted")

        deadline = _ensure_utc(row["server_ends_at"]) + timedelta(seconds=LATE_SUBMISSION_GRACE_SECONDS)
        if now > deadline:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Submission rejected: exceeded server_ends_at + 5s network grace window",
            )

        snapshot = [QuestionFullForStudy.model_validate(q) for q in row["questions_snapshot"]]
        total_score, max_score, details = grade_exam_answers(
            snapshot,
            dict(row["shuffle_map"] or {}),
            req.answers,
        )

        started_at = _ensure_utc(row["started_at"])
        duration_seconds = max(0, int((now - started_at).total_seconds()))

        cur.execute(
            """
            UPDATE exam.attempts
            SET status = 'graded',
                submitted_at = %s,
                score = %s,
                max_score = %s,
                graded_details = %s
            WHERE id = %s AND status = 'in_progress'
            """,
            (
                now,
                total_score,
                max_score,
                Jsonb([d.model_dump() for d in details]),
                attempt_id,
            ),
        )
        if cur.rowcount != 1:
            raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="Attempt already submitted")

        cur.execute(
            """
            INSERT INTO exam.submissions (id, attempt_id, room_id, student_id, answers, submitted_at)
            VALUES (%s, %s, %s, %s, %s, %s)
            """,
            (
                f"sub-{uuid.uuid4().hex[:12]}",
                attempt_id,
                row["room_id"],
                row["student_id"],
                Jsonb([a.model_dump() for a in req.answers]),
                now,
            ),
        )
        conn.commit()

    response = ExamSubmitResponse(
        attempt_id=attempt_id,
        room_code=str(row["room_code"]),
        student_name=str(row["student_name"]),
        score=total_score,
        max_score=max_score,
        submitted_at=now,
        duration_seconds=duration_seconds,
        tab_switch_count=int(row["tab_switch_count"]),
        details=details,
    )
    return response, str(row["student_id"]), str(row["subject_id"])


def _get_leaderboard_db(code: str) -> RoomLeaderboardResponse:
    clean_code = code.strip().upper()
    with get_connection("exam") as conn, conn.cursor(row_factory=dict_row) as cur:
        cur.execute(
            """
            SELECT id, code, title, subject_id, status, questions_snapshot
            FROM exam.rooms
            WHERE code = %s
            """,
            (clean_code,),
        )
        room = cur.fetchone()
        if room is None:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Exam room not found")

        cur.execute(
            """
            SELECT student_name, score, max_score, started_at, submitted_at,
                   tab_switch_count, graded_details
            FROM exam.attempts
            WHERE room_id = %s AND status = 'graded' AND submitted_at IS NOT NULL
            """,
            (room["id"],),
        )
        attempts = list(cur.fetchall())

    return build_room_leaderboard(
        room_code=str(room["code"]),
        title=str(room["title"]),
        subject_id=str(room["subject_id"]),
        room_status=room["status"],  # type: ignore[arg-type]
        snapshot=list(room["questions_snapshot"] or []),
        graded_attempts=attempts,
    )


def build_room_leaderboard(
    *,
    room_code: str,
    title: str,
    subject_id: str,
    snapshot: list[QuestionFullForStudy | dict[str, object]],
    graded_attempts: list[dict[str, object]],
    room_status: str = "open",
) -> RoomLeaderboardResponse:
    """Pure aggregation for class ranking + Top 5 most-missed questions (zero answer leak)."""
    ranked_rows: list[tuple[float, int, datetime, dict[str, object]]] = []
    wrong_tally: dict[str, int] = {}
    seen_tally: dict[str, int] = {}

    for att in graded_attempts:
        started = _ensure_utc(att["started_at"])  # type: ignore[arg-type]
        submitted = _ensure_utc(att["submitted_at"])  # type: ignore[arg-type]
        duration = max(0, int((submitted - started).total_seconds()))
        score_val = float(att["score"] or 0.0)  # type: ignore[arg-type]
        ranked_rows.append((score_val, duration, submitted, att))

        for d in att.get("graded_details") or []:  # type: ignore[union-attr]
            qid = str(d["question_id"])
            seen_tally[qid] = seen_tally.get(qid, 0) + 1
            if not d.get("is_correct", False):
                wrong_tally[qid] = wrong_tally.get(qid, 0) + 1

    ranked_rows.sort(key=lambda item: (-item[0], item[1], item[2]))
    leaderboard = [
        LeaderboardEntry(
            rank=idx + 1,
            student_name=str(att["student_name"]),
            score=score_val,
            max_score=float(att["max_score"] or 0.0),  # type: ignore[arg-type]
            duration_seconds=duration,
            tab_switch_count=int(att["tab_switch_count"] or 0),  # type: ignore[arg-type]
            submitted_at=submitted,
        )
        for idx, (score_val, duration, submitted, att) in enumerate(ranked_rows)
    ]

    q_meta_by_id: dict[str, tuple[object, str, str]] = {}
    for item in snapshot:
        if isinstance(item, dict):
            q_meta_by_id[str(item["id"])] = (
                item["question_type"],
                str(item["chapter_tag"]),
                str(item["prompt"]),
            )
        else:
            q_meta_by_id[item.id] = (item.question_type, item.chapter_tag, item.prompt)

    wrong_candidates: list[TopWrongQuestion] = []
    for qid, w_count in wrong_tally.items():
        meta = q_meta_by_id.get(qid)
        if meta is None or w_count < 1:
            continue
        q_type, q_chapter, q_prompt = meta
        attempts_count = max(1, seen_tally.get(qid, w_count))
        wrong_candidates.append(
            TopWrongQuestion(
                question_id=qid,
                question_type=q_type,  # type: ignore[arg-type]
                chapter_tag=q_chapter,
                prompt=q_prompt,
                wrong_count=w_count,
                attempt_count=attempts_count,
                wrong_rate=round(w_count / attempts_count, 4),
            )
        )
    wrong_candidates.sort(key=lambda x: (-x.wrong_count, -x.wrong_rate, x.question_id))

    return RoomLeaderboardResponse(
        room_code=room_code,
        title=title,
        subject_id=subject_id,
        room_status=room_status,  # type: ignore[arg-type]
        poll_interval_seconds=POLL_INTERVAL_SECONDS,
        total_submitted=len(leaderboard),
        leaderboard=leaderboard,
        top_wrong_questions=wrong_candidates[:5],
    )


@router.post("/rooms", response_model=ExamRoom, status_code=status.HTTP_201_CREATED)
async def create_exam_room(req: ExamRoomCreateRequest, request: Request) -> ExamRoom:
    if not verify_studio_jwt(request.cookies.get(STUDIO_COOKIE_NAME)):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Studio 2FA session required",
        )
    pool = await _fetch_question_pool(request, req.subject_id, req.chapter_tag)
    selected = sample_questions_by_matrix(pool, req.matrix)
    return _insert_room_db(req, selected)


@router.post("/rooms/{code}/join", response_model=ExamJoinResponse)
def join_exam_room(code: str, req: ExamJoinRequest) -> ExamJoinResponse:
    return _join_room_db(code, req, _utc_now())


@router.post("/attempts/{attempt_id}/telemetry", response_model=TelemetryResponse)
def record_attempt_telemetry(attempt_id: str, req: TelemetryRequest) -> TelemetryResponse:
    return _record_telemetry_db(attempt_id, req)


@router.post("/attempts/{attempt_id}/submit", response_model=ExamSubmitResponse)
async def submit_exam_attempt(
    attempt_id: str,
    req: ExamSubmitRequest,
    request: Request,
) -> ExamSubmitResponse:
    result, student_id, subject_id = _submit_attempt_db(attempt_id, req, _utc_now())
    await _push_outcomes_to_learning(request, student_id, subject_id, result.details)
    return result


@router.get("/rooms/{code}/leaderboard", response_model=RoomLeaderboardResponse)
def get_room_leaderboard(code: str) -> RoomLeaderboardResponse:
    # shortcut: dùng polling cho Vercel Serverless (client poll GET /leaderboard mỗi 3-5s);
    # chuyển sang WebSocket / Supabase Realtime khi số phòng thi đồng thời vượt ngưỡng serverless.
    return _get_leaderboard_db(code)
