"""Learning progress router: 4-subject combo, 2-streak wrong bank, and 6-char device sync.

Sources:
- FastAPI APIRouter: https://fastapi.tiangolo.com/tutorial/bigger-applications/
- Python secrets CSPRNG: https://docs.python.org/3/library/secrets.html
"""

from __future__ import annotations

import secrets
import uuid
from datetime import datetime, timedelta, timezone

from fastapi import APIRouter, HTTPException, status
from psycopg.rows import dict_row
from psycopg.types.json import Jsonb

from contracts.hub_contracts import (
    PracticeOutcome,
    RecordOutcomesRequest,
    SubjectComboPayload,
    TransferCodeClaimRequest,
    TransferCodeClaimResponse,
    TransferCodeCreateRequest,
    TransferCodeResponse,
    WrongBankItem,
)
from databases.connection import get_connection

router = APIRouter(prefix="/api/progress", tags=["learning"])

_CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"
_TRANSFER_TTL_MINUTES = 15
_STREAK_TO_CLEAR_DEBT = 2


def generate_sync_code(length: int = 6) -> str:
    return "".join(secrets.choice(_CODE_ALPHABET) for _ in range(length))


def apply_outcome_to_wrong_item(
    existing: WrongBankItem | None,
    *,
    student_id: str,
    subject_id: str,
    outcome: PracticeOutcome,
    now: datetime,
) -> WrongBankItem | None:
    """Pure rule: wrong resets streak & adds/reopens debt; 2 consecutive corrects clears debt."""
    if not outcome.is_correct:
        if existing is None:
            return WrongBankItem(
                id=f"wb-{uuid.uuid4().hex[:12]}",
                student_id=student_id,
                subject_id=subject_id,
                question_id=outcome.question_id,
                chapter_tag=outcome.chapter_tag,
                wrong_count=1,
                consecutive_correct=0,
                mastered=False,
                last_wrong_at=now,
            )
        return existing.model_copy(
            update={
                "chapter_tag": outcome.chapter_tag,
                "wrong_count": existing.wrong_count + 1,
                "consecutive_correct": 0,
                "mastered": False,
                "last_wrong_at": now,
            }
        )

    if existing is None or existing.mastered:
        return existing
    new_streak = existing.consecutive_correct + 1
    return existing.model_copy(
        update={
            "consecutive_correct": new_streak,
            "mastered": new_streak >= _STREAK_TO_CLEAR_DEBT,
        }
    )


def _save_combo_db(device_session_id: str, subject_ids: list[str]) -> SubjectComboPayload:
    sql_query = """
        INSERT INTO progress.student_profiles (student_id, combo_subjects, updated_at)
        VALUES (%s, %s, NOW())
        ON CONFLICT (student_id) DO UPDATE SET
            combo_subjects = EXCLUDED.combo_subjects,
            updated_at = NOW()
    """
    with get_connection("progress") as conn, conn.cursor() as cur:
        cur.execute(sql_query, (device_session_id, Jsonb(subject_ids)))
        conn.commit()
    return SubjectComboPayload(device_session_id=device_session_id, subject_ids=subject_ids)


def _get_combo_db(device_session_id: str) -> list[str]:
    with get_connection("progress") as conn, conn.cursor(row_factory=dict_row) as cur:
        cur.execute(
            "SELECT combo_subjects FROM progress.student_profiles WHERE student_id = %s",
            (device_session_id,),
        )
        row = cur.fetchone()
        return list(row["combo_subjects"]) if row and row.get("combo_subjects") else []


def _list_wrong_bank_db(
    device_session_id: str,
    subject_id: str | None,
    include_mastered: bool,
) -> list[WrongBankItem]:
    clauses = ["student_id = %s"]
    params: list[object] = [device_session_id]
    if subject_id:
        clauses.append("subject_id = %s")
        params.append(subject_id)
    if not include_mastered:
        clauses.append("mastered = FALSE")
    where_sql = " AND ".join(clauses)
    sql_query = f"""
        SELECT id, student_id, subject_id, question_id, chapter_tag,
               wrong_count, consecutive_correct, mastered, last_wrong_at, next_review_at
        FROM progress.wrong_bank
        WHERE {where_sql}
        ORDER BY last_wrong_at DESC
    """
    with get_connection("progress") as conn, conn.cursor(row_factory=dict_row) as cur:
        cur.execute(sql_query, params)
        return [WrongBankItem.model_validate(r) for r in cur.fetchall()]


def _record_outcomes_db(req: RecordOutcomesRequest, now: datetime) -> list[WrongBankItem]:
    question_ids = list(dict.fromkeys(o.question_id for o in req.outcomes))
    updated: list[WrongBankItem] = []
    upsert_rows: list[tuple[object, ...]] = []

    with get_connection("progress") as conn, conn.cursor(row_factory=dict_row) as cur:
        # Batch fetch in 1 roundtrip instead of N SELECT queries per submission.
        cur.execute(
            """
            SELECT id, student_id, subject_id, question_id, chapter_tag,
                   wrong_count, consecutive_correct, mastered, last_wrong_at, next_review_at
            FROM progress.wrong_bank
            WHERE student_id = %s AND question_id = ANY(%s)
            """,
            (req.device_session_id, question_ids),
        )
        existing_by_qid = {
            str(r["question_id"]): WrongBankItem.model_validate(r) for r in cur.fetchall()
        }

        for outcome in req.outcomes:
            existing = existing_by_qid.get(outcome.question_id)
            next_item = apply_outcome_to_wrong_item(
                existing,
                student_id=req.device_session_id,
                subject_id=req.subject_id,
                outcome=outcome,
                now=now,
            )
            if next_item is not None and next_item != existing:
                existing_by_qid[outcome.question_id] = next_item
                upsert_rows.append(
                    (
                        next_item.id,
                        next_item.student_id,
                        next_item.subject_id,
                        next_item.question_id,
                        next_item.chapter_tag,
                        next_item.wrong_count,
                        next_item.consecutive_correct,
                        next_item.mastered,
                        next_item.last_wrong_at,
                        next_item.next_review_at,
                    )
                )
            if next_item is not None:
                updated.append(next_item)

        if upsert_rows:
            cur.executemany(
                """
                INSERT INTO progress.wrong_bank (
                    id, student_id, subject_id, question_id, chapter_tag,
                    wrong_count, consecutive_correct, mastered, last_wrong_at, next_review_at
                )
                VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s)
                ON CONFLICT (student_id, question_id) DO UPDATE SET
                    chapter_tag = EXCLUDED.chapter_tag,
                    wrong_count = EXCLUDED.wrong_count,
                    consecutive_correct = EXCLUDED.consecutive_correct,
                    mastered = EXCLUDED.mastered,
                    last_wrong_at = EXCLUDED.last_wrong_at
                """,
                upsert_rows,
            )
        conn.commit()
    return updated


def _create_transfer_code_db(device_session_id: str, now: datetime) -> TransferCodeResponse:
    expires_at = now + timedelta(minutes=_TRANSFER_TTL_MINUTES)
    with get_connection("progress") as conn, conn.cursor() as cur:
        for _ in range(5):
            code = generate_sync_code(6)
            cur.execute("SELECT 1 FROM progress.transfer_codes WHERE code = %s", (code,))
            if cur.fetchone() is None:
                cur.execute(
                    """
                    INSERT INTO progress.transfer_codes (code, source_student_id, expires_at)
                    VALUES (%s, %s, %s)
                    """,
                    (code, device_session_id, expires_at),
                )
                conn.commit()
                return TransferCodeResponse(code=code, expires_at=expires_at)
    raise HTTPException(status_code=500, detail="Could not allocate unique transfer code")


def _claim_transfer_code_db(
    code: str,
    target_device_session_id: str,
    now: datetime,
) -> TransferCodeClaimResponse:
    clean_code = code.strip().upper()
    with get_connection("progress") as conn, conn.cursor(row_factory=dict_row) as cur:
        cur.execute(
            """
            SELECT code, source_student_id, expires_at, claimed_at
            FROM progress.transfer_codes
            WHERE code = %s
            FOR UPDATE
            """,
            (clean_code,),
        )
        row = cur.fetchone()
        if row is None:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Transfer code not found")
        if row["claimed_at"] is not None:
            raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="Transfer code already claimed")
        expires_at: datetime = row["expires_at"]
        if expires_at.tzinfo is None:
            expires_at = expires_at.replace(tzinfo=timezone.utc)
        if now > expires_at:
            raise HTTPException(status_code=status.HTTP_410_GONE, detail="Transfer code expired")

        source_id = str(row["source_student_id"])
        cur.execute(
            "SELECT combo_subjects FROM progress.student_profiles WHERE student_id = %s",
            (source_id,),
        )
        prof = cur.fetchone()
        combo: list[str] = list(prof["combo_subjects"]) if prof and prof.get("combo_subjects") else []
        if combo and source_id != target_device_session_id:
            cur.execute(
                """
                INSERT INTO progress.student_profiles (student_id, combo_subjects, updated_at)
                VALUES (%s, %s, NOW())
                ON CONFLICT (student_id) DO UPDATE SET
                    combo_subjects = EXCLUDED.combo_subjects,
                    updated_at = NOW()
                """,
                (target_device_session_id, Jsonb(combo)),
            )

        cur.execute(
            """
            SELECT subject_id, question_id, chapter_tag, wrong_count,
                   consecutive_correct, mastered, last_wrong_at, next_review_at
            FROM progress.wrong_bank
            WHERE student_id = %s
            """,
            (source_id,),
        )
        source_items = list(cur.fetchall())
        if source_id != target_device_session_id:
            for item in source_items:
                cur.execute(
                    """
                    INSERT INTO progress.wrong_bank (
                        id, student_id, subject_id, question_id, chapter_tag,
                        wrong_count, consecutive_correct, mastered, last_wrong_at, next_review_at
                    )
                    VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s)
                    ON CONFLICT (student_id, question_id) DO UPDATE SET
                        wrong_count = GREATEST(progress.wrong_bank.wrong_count, EXCLUDED.wrong_count),
                        consecutive_correct = CASE
                            WHEN NOT progress.wrong_bank.mastered OR NOT EXCLUDED.mastered
                            THEN LEAST(progress.wrong_bank.consecutive_correct, EXCLUDED.consecutive_correct)
                            ELSE GREATEST(progress.wrong_bank.consecutive_correct, EXCLUDED.consecutive_correct)
                        END,
                        mastered = (progress.wrong_bank.mastered AND EXCLUDED.mastered),
                        last_wrong_at = GREATEST(progress.wrong_bank.last_wrong_at, EXCLUDED.last_wrong_at)
                    """,
                    (
                        f"wb-{uuid.uuid4().hex[:12]}",
                        target_device_session_id,
                        item["subject_id"],
                        item["question_id"],
                        item["chapter_tag"],
                        item["wrong_count"],
                        item["consecutive_correct"],
                        item["mastered"],
                        item["last_wrong_at"],
                        item["next_review_at"],
                    ),
                )

        cur.execute(
            """
            UPDATE progress.transfer_codes
            SET claimed_by_student_id = %s, claimed_at = %s
            WHERE code = %s
            """,
            (target_device_session_id, now, clean_code),
        )
        conn.commit()
    return TransferCodeClaimResponse(
        device_session_id=target_device_session_id,
        combo_subjects=combo,
        synced_wrong_items=len(source_items),
    )


@router.put("/combo", response_model=SubjectComboPayload)
def save_subject_combo(payload: SubjectComboPayload) -> SubjectComboPayload:
    return _save_combo_db(payload.device_session_id, payload.subject_ids)


@router.get("/{device_session_id}/combo")
def get_subject_combo(device_session_id: str) -> dict[str, object]:
    return {"device_session_id": device_session_id, "subject_ids": _get_combo_db(device_session_id)}


@router.get("/{device_session_id}/wrong-bank", response_model=list[WrongBankItem])
def list_wrong_bank(
    device_session_id: str,
    subject_id: str | None = None,
    include_mastered: bool = False,
) -> list[WrongBankItem]:
    return _list_wrong_bank_db(device_session_id, subject_id, include_mastered)


@router.post("/outcomes", response_model=list[WrongBankItem])
def record_outcomes(req: RecordOutcomesRequest) -> list[WrongBankItem]:
    return _record_outcomes_db(req, datetime.now(timezone.utc))


@router.post("/transfer-code", response_model=TransferCodeResponse)
def create_transfer_code(req: TransferCodeCreateRequest) -> TransferCodeResponse:
    return _create_transfer_code_db(req.device_session_id, datetime.now(timezone.utc))


@router.post("/claim-code", response_model=TransferCodeClaimResponse)
def claim_transfer_code(req: TransferCodeClaimRequest) -> TransferCodeClaimResponse:
    return _claim_transfer_code_db(req.code, req.target_device_session_id, datetime.now(timezone.utc))
