"""Comprehensive edge-case & end-to-end tests for all 5 HUB v2 backend services."""

from __future__ import annotations

import uuid
from datetime import datetime, timedelta, timezone
from io import BytesIO
from pathlib import Path

import pyotp
import pytest
from docx import Document
from fastapi import HTTPException, status
from fastapi.testclient import TestClient

from api.index import app
from contracts.hub_contracts import (
    STUDIO_COOKIE_NAME,
    AnswerPayload,
    ExamJoinResponse,
    ExamMatrix,
    ExamRoom,
    ExamRoomCreateRequest,
    ExamSubmitResponse,
    PracticeOutcome,
    QuestionFullForStudy,
    RecordOutcomesRequest,
    SubjectComboPayload,
    TelemetryRequest,
    TelemetryResponse,
    TransferCodeClaimResponse,
    TransferCodeResponse,
    WrongBankItem,
    clear_revoked_jwts,
    hash_master_password,
    is_short_answer_correct,
    score_part2_tf4,
)
from migration.import_dia_li_12 import load_and_transform_dia_li_12, parse_legacy_catalog
from services.svc_catalog import router as catalog_mod
from services.svc_exam_engine import router as exam_mod
from services.svc_importer import auth as studio_auth_mod
from services.svc_learning import router as learning_mod
from services.svc_question_bank import router as qbank_mod

TEST_STUDIO_PASSWORD = "OwnerMasterPass#2026"
TEST_STUDIO_TOTP_SECRET = "JBSWY3DPEHPK3PXPJBSWY3DPEHPK3PXP"
TEST_STUDIO_JWT_SECRET = "a" * 64
TEST_STUDIO_PW_HASH = hash_master_password(TEST_STUDIO_PASSWORD, salt_hex="00112233445566778899aabbccddeeff")

FORBIDDEN_EXAM_KEYS = {
    "correct_index",
    "correct_flags",
    "accepted_answers",
    "numeric_tolerance",
    "core_point",
    "explanation",
    "shuffle_map",
}


class InMemoryHubBacking:
    """Test-only stateful backing for the 3 isolated schemas (content, exam, progress)."""

    def __init__(self) -> None:
        self.now = datetime(2026, 12, 13, 4, 0, 0, tzinfo=timezone.utc)
        self.subjects: dict[str, dict[str, object]] = {
            "dia12": {
                "slug": "dia12",
                "name": "Địa Lí 12",
                "subtitle": "Tự nhiên · Kinh tế",
                "icon": "🗺️",
                "accent": "#2dd4bf",
            },
            "toan12": {
                "slug": "toan12",
                "name": "Toán Học 12",
                "subtitle": "Giải tích · Hình học",
                "icon": "📐",
                "accent": "#60a5fa",
            },
        }
        self.questions: dict[str, QuestionFullForStudy] = {}
        self.rooms: dict[str, dict[str, object]] = {}
        self.attempts: dict[str, dict[str, object]] = {}
        self.submissions: dict[str, dict[str, object]] = {}
        self.combos: dict[str, list[str]] = {}
        self.wrong_bank: dict[tuple[str, str], WrongBankItem] = {}
        self.transfer_codes: dict[str, dict[str, object]] = {}


@pytest.fixture()
def hub_env(monkeypatch: pytest.MonkeyPatch) -> InMemoryHubBacking:
    store = InMemoryHubBacking()
    studio_auth_mod.reset_studio_auth_state()
    clear_revoked_jwts()
    catalog_mod.invalidate_catalog_cache()
    qbank_mod.invalidate_question_bank_cache()
    monkeypatch.setenv("STUDIO_ADMIN_PASSWORD_HASH", TEST_STUDIO_PW_HASH)
    monkeypatch.setenv("STUDIO_TOTP_SECRET", TEST_STUDIO_TOTP_SECRET)
    monkeypatch.setenv("STUDIO_JWT_SECRET", TEST_STUDIO_JWT_SECRET)
    monkeypatch.setenv("STUDIO_COOKIE_SAMESITE", "strict")
    monkeypatch.setattr(exam_mod, "_utc_now", lambda: store.now)

    # 1. svc_catalog
    def fake_fetch_subject_rows() -> list[dict[str, object]]:
        out: list[dict[str, object]] = []
        for slug, meta in store.subjects.items():
            cnt = sum(1 for q in store.questions.values() if q.subject_id == slug)
            out.append({**meta, "question_count": cnt})
        return out

    monkeypatch.setattr(catalog_mod, "_fetch_subject_rows", fake_fetch_subject_rows)

    # 2. svc_question_bank
    def fake_load_subject_questions(subject_slug: str) -> list[QuestionFullForStudy]:
        return [q for q in store.questions.values() if q.subject_id == subject_slug]

    def fake_upsert_question(question: QuestionFullForStudy) -> QuestionFullForStudy:
        if question.subject_id not in store.subjects:
            raise HTTPException(status_code=404, detail="Subject not found")
        store.questions[question.id] = question
        return question

    def fake_delete_question(question_id: str) -> bool:
        return store.questions.pop(question_id, None) is not None

    monkeypatch.setattr(qbank_mod, "_load_subject_questions", fake_load_subject_questions)
    monkeypatch.setattr(qbank_mod, "_upsert_question_in_db", fake_upsert_question)
    monkeypatch.setattr(qbank_mod, "_delete_question_in_db", fake_delete_question)

    # 3. svc_exam_engine
    def fake_insert_room(req: ExamRoomCreateRequest, selected: list[QuestionFullForStudy]) -> ExamRoom:
        code = exam_mod.generate_room_code()
        room_id = f"room-{uuid.uuid4().hex[:8]}"
        store.rooms[code] = {
            "id": room_id,
            "code": code,
            "title": req.title,
            "subject_id": req.subject_id,
            "duration_minutes": req.duration_minutes,
            "status": "open",
            "snapshot": selected,
        }
        return ExamRoom(
            id=room_id,
            code=code,
            title=req.title,
            subject_id=req.subject_id,
            duration_minutes=req.duration_minutes,
            status="open",
            question_ids=[q.id for q in selected],
            shuffle_questions=True,
            matrix=req.matrix,
        )

    def fake_join_room(code: str, req: exam_mod.ExamJoinRequest, now: datetime) -> ExamJoinResponse:
        room = store.rooms.get(code.strip().upper())
        if room is None:
            raise HTTPException(status_code=404, detail="Room not found")
        snapshot: list[QuestionFullForStudy] = room["snapshot"]  # type: ignore[assignment]

        for att in store.attempts.values():
            if att["room_id"] == room["id"] and att["student_id"] == req.device_session_id:
                if att["status"] != "in_progress":
                    raise HTTPException(status_code=409, detail="Attempt already submitted")
                pub_qs, _ = exam_mod.build_student_exam_view(
                    snapshot, seed=f"{att['id']}:{req.device_session_id}"
                )
                return ExamJoinResponse(
                    attempt_id=str(att["id"]),
                    room_code=str(room["code"]),
                    title=str(room["title"]),
                    subject_id=str(room["subject_id"]),
                    student_name=str(att["student_name"]),
                    started_at=att["started_at"],  # type: ignore[arg-type]
                    server_ends_at=att["server_ends_at"],  # type: ignore[arg-type]
                    server_now=now,
                    questions=pub_qs,
                )

        att_id = f"att-{uuid.uuid4().hex[:8]}"
        ends_at = now + timedelta(minutes=int(room["duration_minutes"]))  # type: ignore[arg-type]
        pub_qs, shuffle_map = exam_mod.build_student_exam_view(
            snapshot, seed=f"{att_id}:{req.device_session_id}"
        )
        store.attempts[att_id] = {
            "id": att_id,
            "room_id": room["id"],
            "room_code": room["code"],
            "subject_id": room["subject_id"],
            "student_id": req.device_session_id,
            "student_name": req.student_name,
            "status": "in_progress",
            "started_at": now,
            "server_ends_at": ends_at,
            "submitted_at": None,
            "score": None,
            "max_score": 0.0,
            "tab_switch_count": 0,
            "shuffle_map": shuffle_map,
            "graded_details": [],
        }
        return ExamJoinResponse(
            attempt_id=att_id,
            room_code=str(room["code"]),
            title=str(room["title"]),
            subject_id=str(room["subject_id"]),
            student_name=req.student_name,
            started_at=now,
            server_ends_at=ends_at,
            server_now=now,
            questions=pub_qs,
        )

    def fake_telemetry(attempt_id: str, req: TelemetryRequest) -> TelemetryResponse:
        att = store.attempts.get(attempt_id)
        if att is None:
            raise HTTPException(status_code=404, detail="Attempt not found")
        if req.device_session_id and req.device_session_id != att["student_id"]:
            raise HTTPException(status_code=403, detail="Device mismatch")
        if att["status"] == "in_progress":
            att["tab_switch_count"] = int(att["tab_switch_count"]) + req.tab_switches_delta  # type: ignore[arg-type]
        return TelemetryResponse(attempt_id=attempt_id, tab_switch_count=int(att["tab_switch_count"]))  # type: ignore[arg-type]

    def fake_submit(
        attempt_id: str,
        req: exam_mod.ExamSubmitRequest,
        now: datetime,
    ) -> tuple[ExamSubmitResponse, str, str]:
        att = store.attempts.get(attempt_id)
        if att is None:
            raise HTTPException(status_code=404, detail="Attempt not found")
        if req.device_session_id and req.device_session_id != att["student_id"]:
            raise HTTPException(status_code=403, detail="Device mismatch")
        if att["status"] != "in_progress" or attempt_id in store.submissions:
            raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="Attempt already submitted")

        deadline = att["server_ends_at"] + timedelta(seconds=exam_mod.LATE_SUBMISSION_GRACE_SECONDS)  # type: ignore[operator]
        if now > deadline:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Submission rejected: exceeded server_ends_at + 5s network grace window",
            )

        room = store.rooms[str(att["room_code"])]
        snapshot: list[QuestionFullForStudy] = room["snapshot"]  # type: ignore[assignment]
        total, max_tot, details = exam_mod.grade_exam_answers(
            snapshot,
            att["shuffle_map"],  # type: ignore[arg-type]
            req.answers,
        )
        duration = max(0, int((now - att["started_at"]).total_seconds()))  # type: ignore[operator]
        att["status"] = "graded"
        att["submitted_at"] = now
        att["score"] = total
        att["max_score"] = max_tot
        att["graded_details"] = [d.model_dump() for d in details]
        store.submissions[attempt_id] = {"answers": [a.model_dump() for a in req.answers], "submitted_at": now}

        resp = ExamSubmitResponse(
            attempt_id=attempt_id,
            room_code=str(att["room_code"]),
            student_name=str(att["student_name"]),
            score=total,
            max_score=max_tot,
            submitted_at=now,
            duration_seconds=duration,
            tab_switch_count=int(att["tab_switch_count"]),  # type: ignore[arg-type]
            details=details,
        )
        return resp, str(att["student_id"]), str(att["subject_id"])

    def fake_leaderboard(code: str) -> exam_mod.RoomLeaderboardResponse:
        room = store.rooms.get(code.strip().upper())
        if room is None:
            raise HTTPException(status_code=404, detail="Room not found")
        graded = [
            a for a in store.attempts.values()
            if a["room_id"] == room["id"] and a["status"] == "graded"
        ]
        return exam_mod.build_room_leaderboard(
            room_code=str(room["code"]),
            title=str(room["title"]),
            subject_id=str(room["subject_id"]),
            snapshot=room["snapshot"],  # type: ignore[arg-type]
            graded_attempts=graded,
        )

    monkeypatch.setattr(exam_mod, "_insert_room_db", fake_insert_room)
    monkeypatch.setattr(exam_mod, "_join_room_db", fake_join_room)
    monkeypatch.setattr(exam_mod, "_record_telemetry_db", fake_telemetry)
    monkeypatch.setattr(exam_mod, "_submit_attempt_db", fake_submit)
    monkeypatch.setattr(exam_mod, "_get_leaderboard_db", fake_leaderboard)

    # 4. svc_learning
    def fake_save_combo(device_id: str, subject_ids: list[str]) -> SubjectComboPayload:
        store.combos[device_id] = list(subject_ids)
        return SubjectComboPayload(device_session_id=device_id, subject_ids=subject_ids)

    def fake_get_combo(device_id: str) -> list[str]:
        return list(store.combos.get(device_id, []))

    def fake_list_wrong(device_id: str, subject_id: str | None, include_mastered: bool) -> list[WrongBankItem]:
        items = [w for (sid, _), w in store.wrong_bank.items() if sid == device_id]
        if subject_id:
            items = [w for w in items if w.subject_id == subject_id]
        if not include_mastered:
            items = [w for w in items if not w.mastered]
        return items

    def fake_record_outcomes(req: RecordOutcomesRequest, now: datetime) -> list[WrongBankItem]:
        out: list[WrongBankItem] = []
        for outcome in req.outcomes:
            key = (req.device_session_id, outcome.question_id)
            existing = store.wrong_bank.get(key)
            nxt = learning_mod.apply_outcome_to_wrong_item(
                existing,
                student_id=req.device_session_id,
                subject_id=req.subject_id,
                outcome=outcome,
                now=store.now,
            )
            if nxt is not None:
                store.wrong_bank[key] = nxt
                out.append(nxt)
        return out

    def fake_create_code(device_id: str, now: datetime) -> TransferCodeResponse:
        code = learning_mod.generate_sync_code(6)
        exp = store.now + timedelta(minutes=15)
        store.transfer_codes[code] = {"source": device_id, "expires_at": exp, "claimed_at": None}
        return TransferCodeResponse(code=code, expires_at=exp)

    def fake_claim_code(code: str, target_id: str, now: datetime) -> TransferCodeClaimResponse:
        clean = code.strip().upper()
        rec = store.transfer_codes.get(clean)
        if rec is None:
            raise HTTPException(status_code=404, detail="Code not found")
        if rec["claimed_at"] is not None:
            raise HTTPException(status_code=409, detail="Already claimed")
        if store.now > rec["expires_at"]:  # type: ignore[operator]
            raise HTTPException(status_code=410, detail="Expired")

        src = str(rec["source"])
        combo = list(store.combos.get(src, []))
        if combo:
            store.combos[target_id] = combo
        src_items = [w for (sid, _), w in store.wrong_bank.items() if sid == src]
        for w in src_items:
            store.wrong_bank[(target_id, w.question_id)] = w.model_copy(update={"student_id": target_id})
        rec["claimed_at"] = store.now
        return TransferCodeClaimResponse(
            device_session_id=target_id,
            combo_subjects=combo,
            synced_wrong_items=len(src_items),
        )

    monkeypatch.setattr(learning_mod, "_save_combo_db", fake_save_combo)
    monkeypatch.setattr(learning_mod, "_get_combo_db", fake_get_combo)
    monkeypatch.setattr(learning_mod, "_list_wrong_bank_db", fake_list_wrong)
    monkeypatch.setattr(learning_mod, "_record_outcomes_db", fake_record_outcomes)
    monkeypatch.setattr(learning_mod, "_create_transfer_code_db", fake_create_code)
    monkeypatch.setattr(learning_mod, "_claim_transfer_code_db", fake_claim_code)

    return store


def _login_studio_2fa(client: TestClient, *, ip: str = "10.0.0.1") -> None:
    studio_auth_mod._USED_TOTP_STEPS.clear()
    code = pyotp.TOTP(TEST_STUDIO_TOTP_SECRET).now()
    res = client.post(
        "/api/studio/auth/login",
        headers={"X-Forwarded-For": ip},
        json={"password": TEST_STUDIO_PASSWORD, "totp_code": code},
    )
    assert res.status_code == 200, res.text
    assert res.json()["authenticated"] is True


def _seed_sample_bank(client: TestClient) -> None:
    _login_studio_2fa(client)
    samples = [
        {
            "id": "dia-mcq-1",
            "subject_id": "dia12",
            "question_type": "part1_mcq",
            "chapter_tag": "Bài 7 · Dân số Việt Nam",
            "prompt": "Dân tộc chiếm tỉ trọng lớn nhất ở Việt Nam là",
            "options": ["Tày", "Kinh", "Thái", "Hoa"],
            "core_point": "Dân tộc Kinh chiếm khoảng 85,3% tổng dân số.",
            "explanation": "Theo Tổng điều tra dân số.",
            "correct_index": 1,
        },
        {
            "id": "dia-mcq-2",
            "subject_id": "dia12",
            "question_type": "part1_mcq",
            "chapter_tag": "Bài 9 · Đô thị hoá",
            "prompt": "Tỉ lệ dân thành thị nước ta hiện nay có xu hướng",
            "options": ["Giảm nhanh", "Tăng liên tục", "Không đổi", "Bằng 0"],
            "core_point": "Quá trình công nghiệp hóa thúc đẩy đô thị hóa tăng.",
            "explanation": "Dân thành thị tăng liên tục qua các năm.",
            "correct_index": 1,
        },
        {
            "id": "dia-tf-1",
            "subject_id": "dia12",
            "question_type": "part2_tf4",
            "chapter_tag": "Bài 7 · Dân số Việt Nam",
            "prompt": "Cho nhận định về đặc điểm dân số nước ta:",
            "statements": ["Quy mô dân số đông", "Cơ cấu dân số trẻ hóa mạnh", "Phân bố chưa hợp lí", "Tỉ lệ tăng tự nhiên tăng vọt"],
            "core_point": "Dân số đông, đang già hóa, phân bố không đều, tăng tự nhiên giảm.",
            "explanation": "Ý a, c đúng; ý b, d sai.",
            "correct_flags": [True, False, True, False],
        },
        {
            "id": "dia-sa-1",
            "subject_id": "dia12",
            "question_type": "part3_short",
            "chapter_tag": "Bài 8 · Lao động và việc làm",
            "prompt": "Tính tỉ lệ thất nghiệp thành thị (đơn vị %).",
            "unit": "%",
            "core_point": "Áp dụng công thức tỉ lệ thất nghiệp.",
            "explanation": "Kết quả là 1,5%.",
            "accepted_answers": ["1,5"],
        },
    ]
    for q in samples:
        r = client.post("/api/admin/questions", json=q)
        assert r.status_code == 200


# ==============================================================================
# 1. MANDATORY EDGE CASES: PART II PROGRESSIVE + PART III DECIMAL NORMALIZATION
# ==============================================================================
@pytest.mark.parametrize(
    ("actual", "expected_score"),
    [
        ([False, True, False, True], 0.0),    # 0 correct
        ([None, None, None, None], 0.0),      # all blank
        ([True, True, False, True], 0.1),     # 1 correct -> 0.1đ
        ([True, False, False, True], 0.25),   # 2 correct -> 0.25đ
        ([True, False, True, True], 0.5),     # 3 correct -> 0.5đ
        ([True, False, None, False], 0.5),    # 3 correct + 1 blank -> 0.5đ
        ([True, False, True, False], 1.0),    # 4 correct -> 1.0đ
    ],
)
def test_part2_tf4_progressive_scoring_all_tiers(
    actual: list[bool | None],
    expected_score: float,
) -> None:
    key = [True, False, True, False]
    assert score_part2_tf4(key, actual) == expected_score


@pytest.mark.parametrize(
    ("student_input", "accepted", "tolerance", "expected"),
    [
        ("1,5", ["1.5"], 0.0, True),
        ("1.5", ["1,5"], 0.0, True),
        ("-1,5", ["-1.5"], 0.0, True),
        ("-0,5", ["-0.5"], 0.0, True),
        ("2,75", ["2.75"], 0.0, True),
        ("  1 , 50  ", ["1.5"], 0.0, True),
        ("01,5", ["1.5"], 0.0, True),
        ("−0,79", ["-0.79"], 0.0, True),
        ("- 2 , 5", ["-2,5"], 0.0, True),
        ("305,9", ["306"], 0.15, True),
        ("305,7", ["306"], 0.15, False),
        ("", ["1,5"], 0.0, False),
        ("   ", ["1,5"], 0.0, False),
        (None, ["1,5"], 0.0, False),
        ("NaN", ["1,5"], 0.0, False),
        ("Infinity", ["1,5"], 0.0, False),
    ],
)
def test_part3_short_decimal_and_whitespace_normalization(
    student_input: str | None,
    accepted: list[str],
    tolerance: float,
    expected: bool,
) -> None:
    assert is_short_answer_correct(student_input, accepted, tolerance) is expected


# ==============================================================================
# 2. CATALOG, VIETNAMESE SEARCH & ADMIN_SECRET AUTH
# ==============================================================================
def test_catalog_has_content_flag_study_search_and_admin_auth(hub_env: InMemoryHubBacking) -> None:
    client = TestClient(app, base_url="https://testserver")

    # Reject unauthenticated requests to protected Studio endpoints
    unauth = client.post(
        "/api/admin/questions",
        json={
            "id": "x1",
            "subject_id": "dia12",
            "question_type": "part3_short",
            "chapter_tag": "c1",
            "prompt": "Hỏi?",
            "core_point": "Cốt lõi",
            "accepted_answers": ["1"],
        },
    )
    assert unauth.status_code == 401
    assert client.post("/api/importer/parse-text", json={"subject_id": "dia12", "raw_text": "x"}).status_code == 401
    assert (
        client.post(
            "/api/rooms",
            json={"subject_id": "dia12", "title": "Test", "duration_minutes": 10, "matrix": {"part1_mcq": 1}},
        ).status_code
        == 401
    )

    _seed_sample_bank(client)

    # Catalog shows dia12 has_content=True (4 questions) and toan12 has_content=False (0 questions)
    subjects = {s["slug"]: s for s in client.get("/api/subjects").json()}
    assert subjects["dia12"]["has_content"] is True
    assert subjects["dia12"]["question_count"] == 4
    assert subjects["toan12"]["has_content"] is False
    assert subjects["toan12"]["question_count"] == 0

    # Instant Vietnamese accent-insensitive search: "do thi hoa" finds "Đô thị hoá"
    search_res = client.get("/api/study/dia12/questions", params={"q": "do thi hoa"})
    assert search_res.status_code == 200
    page = search_res.json()
    assert page["total"] == 1
    assert page["items"][0]["id"] == "dia-mcq-2"


# ==============================================================================
# 3. EXAM ENGINE: /JOIN ANTI-LEAK, SHUFFLE, +5S DEADLINE, ANTI-DUP, LEADERBOARD
# ==============================================================================
def test_exam_join_no_answer_leak_shuffle_and_full_scoring(hub_env: InMemoryHubBacking) -> None:
    client = TestClient(app, base_url="https://testserver")
    _seed_sample_bank(client)

    room_res = client.post(
        "/api/rooms",
        json={
            "subject_id": "dia12",
            "title": "Kiểm tra 15 phút Địa 12",
            "duration_minutes": 15,
            "matrix": {"part1_mcq": 2, "part2_tf4": 1, "part3_short": 1},
        },
    )
    assert room_res.status_code == 201
    room_code = room_res.json()["code"]
    assert len(room_code) == 6

    join_res = client.post(
        f"/api/rooms/{room_code}/join",
        json={"student_name": "Nguyễn Văn A", "device_session_id": "dev-student-a"},
    )
    assert join_res.status_code == 200
    join_body = join_res.json()
    assert "shuffle_map" not in join_body
    for q in join_body["questions"]:
        assert FORBIDDEN_EXAM_KEYS.isdisjoint(q.keys())

    # Idempotent re-join before submit returns identical attempt_id & shuffled options
    rejoin = client.post(
        f"/api/rooms/{room_code}/join",
        json={"student_name": "Nguyễn Văn A", "device_session_id": "dev-student-a"},
    ).json()
    assert rejoin["attempt_id"] == join_body["attempt_id"]
    assert rejoin["questions"] == join_body["questions"]

    # Telemetry increments tab switches
    attempt_id = join_body["attempt_id"]
    tel = client.post(f"/api/attempts/{attempt_id}/telemetry", json={"tab_switches_delta": 2})
    assert tel.status_code == 200
    assert tel.json()["tab_switch_count"] == 2

    # Answer correctly using the student's shuffled display options + "1.5" against "1,5" key!
    answers: list[dict[str, object]] = []
    for q in join_body["questions"]:
        if q["id"] == "dia-mcq-1":
            answers.append(
                {"question_id": q["id"], "question_type": "part1_mcq", "selected_index": q["options"].index("Kinh")}
            )
        elif q["id"] == "dia-mcq-2":
            answers.append(
                {
                    "question_id": q["id"],
                    "question_type": "part1_mcq",
                    "selected_index": q["options"].index("Tăng liên tục"),
                }
            )
        elif q["id"] == "dia-tf-1":
            # Deliberately get 3 of 4 statements right -> must earn 0.5đ progressive!
            true_set = {"Quy mô dân số đông", "Phân bố chưa hợp lí"}
            flags = [s in true_set for s in q["statements"]]
            flags[0] = not flags[0]  # flip 1 statement wrong -> 3/4 correct = 0.5đ
            answers.append({"question_id": q["id"], "question_type": "part2_tf4", "tf4_answers": flags})
        elif q["id"] == "dia-sa-1":
            answers.append({"question_id": q["id"], "question_type": "part3_short", "short_answer": " 1.5 "})

    # Advance clock to EXACTLY server_ends_at + 5s (within 5s network grace window -> MUST SUCCEED!)
    hub_env.now = hub_env.now + timedelta(minutes=15, seconds=5)
    sub_res = client.post(
        f"/api/attempts/{attempt_id}/submit",
        json={"device_session_id": "dev-student-a", "answers": answers},
    )
    assert sub_res.status_code == 200
    sub_body = sub_res.json()
    # Expected score: 0.25 (mcq1) + 0.25 (mcq2) + 0.5 (tf4 3/4) + 0.25 (short "1.5"=="1,5") = 1.25 / 1.75
    assert sub_body["score"] == 1.25
    assert sub_body["max_score"] == 1.75
    assert sub_body["tab_switch_count"] == 2

    # Duplicate submit with same attempt_id -> MUST REJECT with 409 Conflict!
    dup_res = client.post(
        f"/api/attempts/{attempt_id}/submit",
        json={"device_session_id": "dev-student-a", "answers": answers},
    )
    assert dup_res.status_code == 409

    # Wrong question (dia-tf-1 had 3/4 = 0.5 < 1.0) was automatically pushed to svc_learning wrong_bank!
    wb = client.get("/api/progress/dev-student-a/wrong-bank").json()
    assert [item["question_id"] for item in wb] == ["dia-tf-1"]

    # Leaderboard returns student ranking + Top wrong questions without leaking answer keys
    lb = client.get(f"/api/rooms/{room_code}/leaderboard").json()
    assert lb["total_submitted"] == 1
    assert lb["leaderboard"][0]["student_name"] == "Nguyễn Văn A"
    assert lb["top_wrong_questions"][0]["question_id"] == "dia-tf-1"
    assert FORBIDDEN_EXAM_KEYS.isdisjoint(lb["top_wrong_questions"][0].keys())


def test_exam_submit_late_over_5_seconds_rejected(hub_env: InMemoryHubBacking) -> None:
    client = TestClient(app, base_url="https://testserver")
    _seed_sample_bank(client)

    room_code = client.post(
        "/api/rooms",
        json={
            "subject_id": "dia12",
            "title": "Phòng kiểm tra khóa giờ",
            "duration_minutes": 10,
            "matrix": {"part1_mcq": 1, "part2_tf4": 0, "part3_short": 0},
        },
    ).json()["code"]

    join_body = client.post(
        f"/api/rooms/{room_code}/join",
        json={"student_name": "Trần Thị Trễ", "device_session_id": "dev-late-student"},
    ).json()

    # Advance server clock to 10m + 5.1s (> 5s grace limit) -> MUST REJECT with 403!
    hub_env.now = hub_env.now + timedelta(minutes=10, seconds=5, milliseconds=100)
    late_res = client.post(
        f"/api/attempts/{join_body['attempt_id']}/submit",
        json={"device_session_id": "dev-late-student", "answers": []},
    )
    assert late_res.status_code == 403


def test_leaderboard_caps_top_wrong_questions_at_five() -> None:
    snapshot = [
        QuestionFullForStudy(
            id=f"q-{i}",
            subject_id="dia12",
            question_type="part3_short",
            chapter_tag="c1",
            prompt=f"Câu {i}",
            core_point=f"Ý {i}",
            accepted_answers=["1"],
        )
        for i in range(1, 8)
    ]
    base_time = datetime(2026, 12, 13, 4, 0, 0, tzinfo=timezone.utc)
    graded_attempts = [
        {
            "student_name": "HS1",
            "score": 1.0,
            "max_score": 1.75,
            "started_at": base_time,
            "submitted_at": base_time + timedelta(minutes=5),
            "tab_switch_count": 0,
            "graded_details": [
                {"question_id": f"q-{i}", "is_correct": i == 7} for i in range(1, 8)
            ],
        },
        {
            "student_name": "HS2",
            "score": 1.25,
            "max_score": 1.75,
            "started_at": base_time,
            "submitted_at": base_time + timedelta(minutes=4),
            "tab_switch_count": 1,
            "graded_details": [
                {"question_id": f"q-{i}", "is_correct": i in (6, 7)} for i in range(1, 8)
            ],
        },
    ]
    lb = exam_mod.build_room_leaderboard(
        room_code="ABC123",
        title="Test",
        subject_id="dia12",
        room_status="closed",
        snapshot=snapshot,
        graded_attempts=graded_attempts,
    )
    assert lb.room_status == "closed"
    assert [e.student_name for e in lb.leaderboard] == ["HS2", "HS1"]
    assert len(lb.top_wrong_questions) == 5
    assert all(item.question_id != "q-7" for item in lb.top_wrong_questions)
    assert lb.top_wrong_questions[-1].wrong_count >= 1


# ==============================================================================
# 4. LEARNING: 2-CONSECUTIVE-CORRECT WRONG BANK + 4-SUBJECT COMBO + DEVICE SYNC
# ==============================================================================
def test_wrong_bank_requires_two_consecutive_corrects_and_transfer_code(
    hub_env: InMemoryHubBacking,
) -> None:
    client = TestClient(app)

    # Save 4-subject graduation combo (rejects duplicates)
    bad_combo = client.put(
        "/api/progress/combo",
        json={"device_session_id": "dev-laptop", "subject_ids": ["toan12", "van12", "dia12", "dia12"]},
    )
    assert bad_combo.status_code == 422

    ok_combo = client.put(
        "/api/progress/combo",
        json={"device_session_id": "dev-laptop", "subject_ids": ["toan12", "van12", "dia12", "su12"]},
    )
    assert ok_combo.status_code == 200

    # 1. Wrong -> enters wrong bank (wrong_count=1, streak=0, mastered=False)
    client.post(
        "/api/progress/outcomes",
        json={
            "device_session_id": "dev-laptop",
            "subject_id": "dia12",
            "outcomes": [{"question_id": "q-10", "chapter_tag": "Bài 7", "is_correct": False}],
        },
    )
    # 2. 1st correct -> streak=1, STILL NOT MASTERED!
    client.post(
        "/api/progress/outcomes",
        json={
            "device_session_id": "dev-laptop",
            "subject_id": "dia12",
            "outcomes": [{"question_id": "q-10", "chapter_tag": "Bài 7", "is_correct": True}],
        },
    )
    wb_after_1 = client.get("/api/progress/dev-laptop/wrong-bank").json()
    assert len(wb_after_1) == 1
    assert wb_after_1[0]["consecutive_correct"] == 1
    assert wb_after_1[0]["mastered"] is False

    # 3. Wrong again -> streak resets to 0, wrong_count=2!
    client.post(
        "/api/progress/outcomes",
        json={
            "device_session_id": "dev-laptop",
            "subject_id": "dia12",
            "outcomes": [{"question_id": "q-10", "chapter_tag": "Bài 7", "is_correct": False}],
        },
    )
    wb_reset = client.get("/api/progress/dev-laptop/wrong-bank").json()
    assert wb_reset[0]["wrong_count"] == 2
    assert wb_reset[0]["consecutive_correct"] == 0

    # 4. Sync progress from laptop -> phone via 6-char transfer code BEFORE clearing debt
    code_res = client.post("/api/progress/transfer-code", json={"device_session_id": "dev-laptop"}).json()
    assert len(code_res["code"]) == 6

    claim_res = client.post(
        "/api/progress/claim-code",
        json={"code": code_res["code"].lower(), "target_device_session_id": "dev-phone"},
    )
    assert claim_res.status_code == 200
    assert claim_res.json()["combo_subjects"] == ["toan12", "van12", "dia12", "su12"]
    assert claim_res.json()["synced_wrong_items"] == 1

    # Re-claiming same code -> 409 Conflict
    assert (
        client.post(
            "/api/progress/claim-code",
            json={"code": code_res["code"], "target_device_session_id": "dev-other"},
        ).status_code
        == 409
    )

    # 5. Two consecutive correct answers on phone -> clears debt (mastered=True)!
    for _ in range(2):
        client.post(
            "/api/progress/outcomes",
            json={
                "device_session_id": "dev-phone",
                "subject_id": "dia12",
                "outcomes": [{"question_id": "q-10", "chapter_tag": "Bài 7", "is_correct": True}],
            },
        )
    assert client.get("/api/progress/dev-phone/wrong-bank").json() == []
    all_phone = client.get("/api/progress/dev-phone/wrong-bank", params={"include_mastered": True}).json()
    assert all_phone[0]["mastered"] is True
    assert all_phone[0]["consecutive_correct"] == 2


# ==============================================================================
# 5. IMPORTER (.TXT, .DOCX, .PDF + LINE ERRORS) & ĐỊA LÍ 12 MIGRATION (80 Qs)
# ==============================================================================
def test_importer_vietnamese_parser_three_types_line_errors_and_docx_pdf(hub_env: InMemoryHubBacking) -> None:
    client = TestClient(app, base_url="https://testserver")
    _login_studio_2fa(client)

    raw_text = """Bài 7: Dân số Việt Nam

Câu 1: Dân tộc có số dân đông nhất Việt Nam là
A. Tày.
*B. Kinh.
C. Thái.
D. Mường.
Ý cốt lõi: Người Kinh chiếm khoảng 85,3% dân số cả nước.
Giải thích: Theo Tổng điều tra dân số và nhà ở.

Câu 2: Cho thông tin về lao động nước ta:
a) Nguồn lao động dồi dào (Đ)
b) Tỉ lệ lao động qua đào tạo đạt 99% (S)
c) Phân bố lao động đồng đều giữa các vùng (S)
d) Chất lượng lao động ngày càng nâng lên (Đ)
Ý cốt lõi: Lao động dồi dào, chất lượng tăng nhưng phân bố chưa đều.

Câu 3: Năm 2024, tỉ lệ dân thành thị là bao nhiêu %?
Đơn vị: %
Đáp án: 38,5
Ý cốt lõi: Tỉ lệ dân thành thị = Dân thành thị / Tổng dân số.

Câu 4: Câu bị lỗi thiếu ý cốt lõi và sai đáp án
A. Một
B. Hai
C. Ba
D. Bốn
Đáp án: E
"""
    res = client.post(
        "/api/importer/parse-text",
        json={"subject_id": "dia12", "raw_text": raw_text, "id_prefix": "imp"},
    )
    assert res.status_code == 200
    body = res.json()
    assert len(body["questions"]) == 3
    assert [q["question_type"] for q in body["questions"]] == ["part1_mcq", "part2_tf4", "part3_short"]
    assert body["questions"][0]["correct_index"] == 1
    assert body["questions"][1]["correct_flags"] == [True, False, False, True]
    assert body["questions"][2]["accepted_answers"] == ["38,5"]

    # Câu 4 starts on line 23 (missing Ý cốt lõi:) and has invalid 'Đáp án: E' on line 28
    err_lines = {e["line"] for e in body["errors"]}
    assert 23 in err_lines
    assert 28 in err_lines

    # Test real in-memory .docx upload via python-docx
    doc = Document()
    doc.add_paragraph("Câu 1: Thủ đô của Việt Nam là")
    doc.add_paragraph("A. Hà Nội")
    doc.add_paragraph("B. Huế")
    doc.add_paragraph("C. Đà Nẵng")
    doc.add_paragraph("D. Cần Thơ")
    doc.add_paragraph("Đáp án: A")
    doc.add_paragraph("Ý cốt lõi: Hà Nội là thủ đô nước CHXHCN Việt Nam.")
    docx_buf = BytesIO()
    doc.save(docx_buf)

    docx_res = client.post(
        "/api/importer/parse-file",
        data={"subject_id": "dia12", "default_chapter_tag": "tong-hop"},
        files={
            "file": (
                "de-cuong.docx",
                docx_buf.getvalue(),
                "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
            )
        },
    )
    assert docx_res.status_code == 200
    assert len(docx_res.json()["questions"]) == 1
    assert docx_res.json()["errors"] == []

    # Test real in-memory .txt upload
    txt_bytes = (
        "Câu 1: Kết quả phép tính 3 / 2 là bao nhiêu?\n"
        "Đáp án: 1,5\n"
        "Ý cốt lõi: 3 chia 2 bằng 1,5.\n"
    ).encode("utf-8")
    txt_res = client.post(
        "/api/importer/parse-file",
        data={"subject_id": "dia12", "default_chapter_tag": "tong-hop"},
        files={"file": ("cau-hoi.txt", txt_bytes, "text/plain")},
    )
    assert txt_res.status_code == 200
    assert len(txt_res.json()["questions"]) == 1
    assert txt_res.json()["questions"][0]["accepted_answers"] == ["1,5"]

    # Test real in-memory .pdf upload via pypdf
    pdf_stream = (
        b"BT /F1 12 Tf 72 720 Td "
        b"(Cau 1: So dan Viet Nam tren 100 trieu nguoi?) Tj "
        b"0 -18 Td (Dap an: 100) Tj "
        b"0 -18 Td (Core point: Dan so dong.) Tj ET"
    )
    objs = [
        b"1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n",
        b"2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n",
        b"3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>\nendobj\n",
        b"4 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\nendobj\n",
        f"5 0 obj\n<< /Length {len(pdf_stream)} >>\nstream\n".encode("ascii")
        + pdf_stream
        + b"\nendstream\nendobj\n",
    ]
    buf = bytearray(b"%PDF-1.4\n")
    offsets: list[int] = [0]
    for obj in objs:
        offsets.append(len(buf))
        buf.extend(obj)
    xref_pos = len(buf)
    buf.extend(f"xref\n0 {len(offsets)}\n0000000000 65535 f \n".encode("ascii"))
    for off in offsets[1:]:
        buf.extend(f"{off:010d} 00000 n \n".encode("ascii"))
    buf.extend(
        f"trailer\n<< /Size {len(offsets)} /Root 1 0 R >>\nstartxref\n{xref_pos}\n%%EOF\n".encode("ascii")
    )

    pdf_res = client.post(
        "/api/importer/parse-file",
        data={"subject_id": "dia12", "default_chapter_tag": "tong-hop"},
        files={"file": ("de-thi.pdf", bytes(buf), "application/pdf")},
    )
    assert pdf_res.status_code == 200
    assert pdf_res.json()["errors"] == []
    assert len(pdf_res.json()["questions"]) == 1
    assert pdf_res.json()["questions"][0]["accepted_answers"] == ["100"]


def test_dia_li_12_migration_transforms_all_80_questions(tmp_path: Path) -> None:
    subjects = parse_legacy_catalog()
    assert len(subjects) == 12

    questions = load_and_transform_dia_li_12(chart_out_dir=tmp_path)
    assert len(questions) == 80
    assert sum(1 for q in questions if q.question_type == "part1_mcq") == 60
    assert sum(1 for q in questions if q.question_type == "part2_tf4") == 10
    assert sum(1 for q in questions if q.question_type == "part3_short") == 10

    # Verify the 4 embedded base64 SVG charts were extracted to files & linked via MediaAssetRef
    svg_files = list((tmp_path / "dia12").glob("*.svg"))
    assert len(svg_files) == 4
    with_media = [q for q in questions if q.media_assets]
    assert len(with_media) == 4
    assert all(q.media_assets[0].bucket == "exam-assets" for q in with_media)


def test_studio_2fa_lockout_cookie_crud_logout_and_setup_cli(
    hub_env: InMemoryHubBacking, capsys: pytest.CaptureFixture[str]
) -> None:
    from services.svc_importer.scripts import setup_studio_2fa

    client = TestClient(app, base_url="https://testserver")
    assert client.get("/api/studio/auth/session").json() == {"authenticated": False, "expires_at": None}

    valid_totp = pyotp.TOTP(TEST_STUDIO_TOTP_SECRET).now()
    bad_totp = "000000" if valid_totp != "000000" else "999999"

    # 5 failed attempts from attacker IP -> 6th locked with 429
    for i in range(5):
        payload = (
            {"password": "wrong-password", "totp_code": valid_totp}
            if i < 3
            else {"password": TEST_STUDIO_PASSWORD, "totp_code": bad_totp}
        )
        r = client.post("/api/studio/auth/login", headers={"X-Forwarded-For": "203.0.113.9"}, json=payload)
        assert r.status_code == 401

    locked = client.post(
        "/api/studio/auth/login",
        headers={"X-Forwarded-For": "203.0.113.9"},
        json={"password": TEST_STUDIO_PASSWORD, "totp_code": valid_totp},
    )
    assert locked.status_code == 429

    # Owner login from clean IP succeeds and issues HttpOnly; Secure; SameSite=Strict cookie
    ok = client.post(
        "/api/studio/auth/login",
        headers={"X-Forwarded-For": "198.51.100.2"},
        json={"password": TEST_STUDIO_PASSWORD, "totp_code": valid_totp},
    )
    assert ok.status_code == 200
    set_cookie = (ok.headers.get("set-cookie") or "").lower()
    assert STUDIO_COOKIE_NAME in set_cookie
    assert "httponly" in set_cookie
    assert "secure" in set_cookie
    assert "samesite=strict" in set_cookie
    assert client.get("/api/studio/auth/session").json()["authenticated"] is True

    # Replaying exact same TOTP code in the same 30s step is rejected
    replay = client.post(
        "/api/studio/auth/login",
        headers={"X-Forwarded-For": "198.51.100.3"},
        json={"password": TEST_STUDIO_PASSWORD, "totp_code": valid_totp},
    )
    assert replay.status_code == 401

    # Authenticated POST -> PATCH -> DELETE on question bank
    q_payload = {
        "id": "dia-2fa-q1",
        "subject_id": "dia12",
        "question_type": "part3_short",
        "chapter_tag": "Bài 7",
        "prompt": "Kết quả -1,5 là gì?",
        "core_point": "Ý cốt lõi",
        "accepted_answers": ["-1,5"],
    }
    assert client.post("/api/admin/questions", json=q_payload).status_code == 200
    q_payload["prompt"] = "Cập nhật câu hỏi?"
    assert client.patch("/api/admin/questions/dia-2fa-q1", json=q_payload).status_code == 200
    assert client.delete("/api/admin/questions/dia-2fa-q1").status_code == 200

    # Logout immediately revokes the JWT token
    raw_token = client.cookies.get(STUDIO_COOKIE_NAME)
    assert raw_token
    out = client.post("/api/studio/auth/logout")
    assert out.status_code == 200
    assert out.json()["authenticated"] is False
    # Even if someone replays the old cookie header, revocation rejects it with 401
    reused = client.post(
        "/api/admin/questions",
        headers={"Cookie": f"{STUDIO_COOKIE_NAME}={raw_token}"},
        json=q_payload,
    )
    assert reused.status_code == 401

    # Setup CLI generates valid .env secrets
    exit_code = setup_studio_2fa.main(["--password", "StrongOwnerPass!2026"])
    assert exit_code == 0
    cli_out = capsys.readouterr().out
    assert "STUDIO_ADMIN_PASSWORD_HASH=pbkdf2_sha256$" in cli_out
    assert "STUDIO_TOTP_SECRET=" in cli_out
    assert "STUDIO_JWT_SECRET=" in cli_out


def test_backend_gzip_etag_304_bootstrap_and_ttl_invalidation(hub_env: InMemoryHubBacking) -> None:
    client = TestClient(app, base_url="https://testserver")
    _seed_sample_bank(client)

    # 1. GET /api/subjects returns ETag + Cache-Control and honors If-None-Match -> 304
    r1 = client.get("/api/subjects", headers={"Accept-Encoding": "gzip"})
    assert r1.status_code == 200
    assert "max-age=60" in (r1.headers.get("cache-control") or "")
    etag = r1.headers.get("etag")
    assert etag
    r304 = client.get("/api/subjects", headers={"If-None-Match": etag})
    assert r304.status_code == 304

    # 2. GET /api/study/dia12/questions returns ETag + GZip for > 500B payload + 304
    q1 = client.get("/api/study/dia12/questions", headers={"Accept-Encoding": "gzip"})
    assert q1.status_code == 200
    assert q1.headers.get("content-encoding") == "gzip"
    q_etag = q1.headers.get("etag")
    assert q_etag
    q304 = client.get("/api/study/dia12/questions", headers={"If-None-Match": q_etag})
    assert q304.status_code == 304

    # 3. GET /api/bootstrap combines subjects + wrong_bank in 1 round-trip
    boot = client.get("/api/bootstrap", params={"device_session_id": "dev-boot-1"})
    assert boot.status_code == 200
    body = boot.json()
    assert len(body["subjects"]) >= 1
    assert isinstance(body["wrong_bank"], list)
    assert "server_now" in body

    # 4. Admin write invalidates both question_bank and catalog TTL caches
    new_q = {
        "id": "dia-cache-bust",
        "subject_id": "dia12",
        "question_type": "part3_short",
        "chapter_tag": "Bài 7",
        "prompt": "Câu mới kiểm tra xóa cache?",
        "core_point": "Ý cốt lõi",
        "accepted_answers": ["2,75"],
    }
    assert client.post("/api/admin/questions", json=new_q).status_code == 200
    q2 = client.get("/api/study/dia12/questions")
    assert q2.json()["total"] == 5
    assert q2.headers.get("etag") != q_etag
    s2 = {s["slug"]: s for s in client.get("/api/subjects").json()}
    assert s2["dia12"]["question_count"] == 5
