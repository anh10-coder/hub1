"""Verification tests for HUB v2 contracts, storage guards, DB isolation, and FastAPI gateway.

Source:
- FastAPI TestClient: https://fastapi.tiangolo.com/tutorial/testing/
"""

from __future__ import annotations

from datetime import datetime, timedelta, timezone
from unittest.mock import MagicMock, patch

import pytest
from fastapi.testclient import TestClient
from pydantic import ValidationError

from api.index import app
from contracts.hub_contracts import (
    AnswerPayload,
    ExamAttempt,
    ExamRoom,
    ExamSubmission,
    MediaAssetRef,
    QuestionFullForStudy,
    QuestionPublicForExam,
    WrongBankItem,
    score_part2_tf4,
)
from databases.connection import get_connection, get_database_url
from storage.adapter import (
    LocalDiskStorageAdapter,
    SupabaseStorageAdapter,
    parse_byte_range,
    sanitize_asset_key,
    validate_bucket,
    validate_mime_type,
)

client = TestClient(app)

FORBIDDEN_EXAM_KEYS = {
    "correct_index",
    "correct_flags",
    "accepted_answers",
    "numeric_tolerance",
    "core_point",
    "explanation",
}


def test_public_exam_model_has_no_answer_fields() -> None:
    assert FORBIDDEN_EXAM_KEYS.isdisjoint(QuestionPublicForExam.model_fields.keys())


def test_public_exam_forbids_leaked_answer_inputs() -> None:
    with pytest.raises(ValidationError):
        QuestionPublicForExam(
            id="q-mcq-1",
            subject_id="dia12",
            question_type="part1_mcq",
            prompt="Dân tộc chiếm tỉ trọng lớn nhất?",
            chapter_tag="bai-7-dan-so",
            options=["Tày", "Kinh", "Thái", "Hoa"],
            correct_index=1,  # type: ignore[call-arg]
        )


def test_public_exam_rejects_blank_strings_and_double_slash_asset_keys() -> None:
    with pytest.raises(ValidationError):
        QuestionPublicForExam(
            id="q-blank",
            subject_id="dia12",
            question_type="part1_mcq",
            prompt="   ",
            chapter_tag="bai-7",
            options=["A", "B", "C", "D"],
        )
    with pytest.raises(ValidationError):
        QuestionPublicForExam(
            id="q-blank-opt",
            subject_id="dia12",
            question_type="part1_mcq",
            prompt="Valid prompt",
            chapter_tag="bai-7",
            options=["A", "   ", "C", "D"],
        )
    with pytest.raises(ValidationError):
        MediaAssetRef(bucket="exam-assets", asset_key="dia12//chart.png")


def test_all_three_thpt_types_strip_answers_in_to_public_exam() -> None:
    mcq = QuestionFullForStudy(
        id="q-1",
        subject_id="dia12",
        question_type="part1_mcq",
        prompt="Tỉ lệ gia tăng dân số hiện nay có xu hướng?",
        chapter_tag="bai-7-dan-so",
        options=["Tăng mạnh", "Giảm dần", "Ổn định", "Tăng dần"],
        media_assets=[MediaAssetRef(bucket="exam-assets", asset_key="dia12/chart-1.png")],
        core_point="Tỉ lệ gia tăng dân số nước ta giảm dần.",
        explanation="Nhờ thực hiện tốt chính sách dân số.",
        correct_index=1,
    )
    tf4 = QuestionFullForStudy(
        id="q-2",
        subject_id="dia12",
        question_type="part2_tf4",
        prompt="Cho bảng số liệu dân số...",
        chapter_tag="bai-7-dan-so",
        statements=["Ý a", "Ý b", "Ý c", "Ý d"],
        core_point="Quy mô dân số đông, cơ cấu đang già hóa.",
        explanation="Phân tích từ bảng số liệu.",
        correct_flags=[True, False, True, True],
    )
    short = QuestionFullForStudy(
        id="q-3",
        subject_id="dia12",
        question_type="part3_short",
        prompt="Tính mật độ dân số năm 2023 (người/km²).",
        chapter_tag="bai-7-dan-so",
        unit="người/km²",
        core_point="Mật độ = Dân số / Diện tích.",
        explanation="100.3 triệu / 331.34 nghìn km² ≈ 303.",
        accepted_answers=["303", "302.7"],
        numeric_tolerance=0.5,
    )

    for full_q in (mcq, tf4, short):
        pub = full_q.to_public_exam()
        dumped = pub.model_dump()
        assert isinstance(pub, QuestionPublicForExam)
        assert not isinstance(pub, QuestionFullForStudy)
        assert FORBIDDEN_EXAM_KEYS.isdisjoint(dumped.keys())


def test_tf4_progressive_scoring() -> None:
    expected = [True, False, True, False]
    assert score_part2_tf4(expected, [False, True, False, True]) == 0.0
    assert score_part2_tf4(expected, [True, True, False, True]) == 0.1
    assert score_part2_tf4(expected, [True, False, False, True]) == 0.25
    assert score_part2_tf4(expected, [True, False, True, True]) == 0.5
    assert score_part2_tf4(expected, [True, False, True, False]) == 1.0


def test_exam_and_progress_contracts() -> None:
    now = datetime.now(timezone.utc)
    room = ExamRoom(
        id="room-1",
        code="DIA12-HK1",
        title="Thi thử Địa lí 12",
        subject_id="dia12",
        duration_minutes=50,
        status="open",
        starts_at=now,
        ends_at=now + timedelta(minutes=60),
        question_ids=["q-1", "q-2", "q-3"],
    )
    attempt = ExamAttempt(
        id="att-1",
        room_id=room.id,
        student_id="stu-1",
        started_at=now,
    )
    submission = ExamSubmission(
        attempt_id=attempt.id,
        room_id=room.id,
        student_id="stu-1",
        answers=[
            AnswerPayload(question_id="q-1", question_type="part1_mcq", selected_index=1),
            AnswerPayload(question_id="q-2", question_type="part2_tf4", tf4_answers=[True, False, None, True]),
            AnswerPayload(question_id="q-3", question_type="part3_short", short_answer="303"),
        ],
        submitted_at=now + timedelta(minutes=35),
    )
    wrong = WrongBankItem(
        id="wb-1",
        student_id="stu-1",
        subject_id="dia12",
        question_id="q-2",
        chapter_tag="bai-7-dan-so",
        wrong_count=2,
        last_wrong_at=now,
    )
    assert len(submission.answers) == 3
    assert wrong.mastered is False


def test_storage_guards_reject_traversal_bad_mime_and_invalid_upload() -> None:
    assert validate_bucket("ambient-media") == "ambient-media"
    assert sanitize_asset_key("cr7/hero.png") == "cr7/hero.png"
    assert validate_mime_type("ambient-media", "video/mp4; charset=binary") == "video/mp4"

    with pytest.raises(ValueError):
        validate_bucket("unknown-bucket")
    with pytest.raises(ValueError):
        validate_mime_type("exam-assets", "application/x-msdownload")
    for bad_key in ("../etc/passwd", "a/../../b.png", "/abs/path.png", "a\\b.png", "%2e%2e/x.png", "a//b.png"):
        with pytest.raises(ValueError):
            sanitize_asset_key(bad_key)

    adapter = SupabaseStorageAdapter("https://proj.supabase.co", "test-key")
    with pytest.raises(ValueError):
        adapter.upload("exam-assets", "q1.png", b"", "image/png")
    with pytest.raises(ValueError):
        adapter.upload("exam-assets", "q1.png", b"data", "image/png", cache_control=-1)

    fake_res = MagicMock()
    fake_res.json.return_value = {"signedURL": "object/sign/exam-assets/q1.png?token=abc"}
    with patch("storage.adapter.httpx.post", return_value=fake_res):
        signed = adapter.create_signed_url("exam-assets", "q1.png", expires_in=60)
        assert signed == "https://proj.supabase.co/storage/v1/object/sign/exam-assets/q1.png?token=abc"


def test_local_disk_storage_adapter_and_http_range_streaming(tmp_path) -> None:
    local = LocalDiskStorageAdapter(tmp_path)
    payload = b"0123456789abcdefghij"
    key = local.upload("ambient-media", "music/rain.mp3", payload, "audio/mpeg")
    assert key == "music/rain.mp3"
    assert local.get_public_url("ambient-media", key) == "/storage/ambient-media/music/rain.mp3"

    chunk, start, end, total = local.read_range("ambient-media", key, "bytes=4-9")
    assert (chunk, start, end, total) == (b"456789", 4, 9, 20)

    suffix_chunk, s_start, s_end, s_total = local.read_range("ambient-media", key, "bytes=-5")
    assert (suffix_chunk, s_start, s_end, s_total) == (b"fghij", 15, 19, 20)

    with pytest.raises(ValueError):
        parse_byte_range("bytes=25-30", 20)
    with pytest.raises(ValueError):
        local.upload("ambient-media", "../escape.mp3", b"x", "audio/mpeg")

    local.delete("ambient-media", key)
    with pytest.raises(FileNotFoundError):
        local.read_range("ambient-media", key)


def test_database_connection_guards_and_commits_search_path(monkeypatch: pytest.MonkeyPatch) -> None:
    with pytest.raises(ValueError):
        get_database_url("public")  # type: ignore[arg-type]

    monkeypatch.delenv("DB_CONTENT_URL", raising=False)
    with pytest.raises(RuntimeError):
        get_database_url("content")

    monkeypatch.setenv("DB_EXAM_URL", "postgresql://example/db")
    fake_conn = MagicMock()
    with patch("databases.connection.psycopg.connect", return_value=fake_conn) as mock_connect:
        with get_connection("exam") as conn:
            assert conn is fake_conn
    mock_connect.assert_called_once_with("postgresql://example/db", prepare_threshold=None)
    fake_conn.commit.assert_called_once()
    fake_conn.close.assert_called_once()


def test_api_health_and_mounted_routes() -> None:
    res = client.get("/api/health")
    assert res.status_code == 200
    body = res.json()
    assert body["status"] == "ok"
    assert set(body["services"]) == {
        "svc_catalog",
        "svc_question_bank",
        "svc_exam_engine",
        "svc_learning",
        "svc_importer",
    }
    route_paths = set(app.openapi()["paths"].keys())
    for expected_path in (
        "/api/subjects",
        "/api/study/{subject_slug}/questions",
        "/api/admin/questions",
        "/api/admin/questions/{question_id}",
        "/api/studio/auth/login",
        "/api/studio/auth/logout",
        "/api/studio/auth/session",
        "/api/rooms",
        "/api/rooms/{code}/join",
        "/api/attempts/{attempt_id}/telemetry",
        "/api/attempts/{attempt_id}/submit",
        "/api/rooms/{code}/leaderboard",
        "/api/progress/transfer-code",
        "/api/progress/claim-code",
        "/api/importer/parse-text",
        "/api/importer/parse-file",
    ):
        assert expected_path in route_paths


def test_no_cross_service_imports_in_services_zone() -> None:
    import ast
    from pathlib import Path

    services_dir = Path(__file__).resolve().parents[1] / "services"
    svc_names = {p.name for p in services_dir.iterdir() if p.is_dir() and p.name.startswith("svc_")}

    for py_file in services_dir.rglob("*.py"):
        owner_svc = py_file.relative_to(services_dir).parts[0]
        tree = ast.parse(py_file.read_text(encoding="utf-8"), filename=str(py_file))
        for node in ast.walk(tree):
            targets: list[str] = []
            if isinstance(node, ast.Import):
                targets.extend(alias.name for alias in node.names)
            elif isinstance(node, ast.ImportFrom) and node.module:
                targets.append(node.module)
            for mod in targets:
                assert not mod.startswith(("apps", "storage")), f"Forbidden zone import {mod} in {py_file}"
                for other_svc in svc_names - {owner_svc}:
                    assert other_svc not in mod.split("."), (
                        f"Cross-service import {mod} inside {owner_svc} ({py_file})"
                    )


def test_api_cors_restricts_origins() -> None:
    allowed = client.options(
        "/api/health",
        headers={
            "Origin": "http://127.0.0.1:5500",
            "Access-Control-Request-Method": "POST",
            "Access-Control-Request-Headers": "Content-Type",
        },
    )
    assert allowed.status_code == 200
    assert allowed.headers.get("access-control-allow-origin") == "http://127.0.0.1:5500"
    assert allowed.headers.get("access-control-allow-credentials") == "true"
    assert "content-type" in (allowed.headers.get("access-control-allow-headers") or "").lower()

    blocked = client.options(
        "/api/health",
        headers={
            "Origin": "https://evil.example",
            "Access-Control-Request-Method": "GET",
        },
    )
    assert blocked.headers.get("access-control-allow-origin") is None


def test_api_rate_limit_blocks_excess_requests(monkeypatch: pytest.MonkeyPatch) -> None:
    import api.index as gw

    gw._RATE_BUCKETS.clear()
    monkeypatch.setenv("RATE_LIMIT_ENABLED", "true")
    for _ in range(15):
        # Use /api/progress/claim-code (cap=15/min); validation fails fast with 422 before DB
        r = client.post("/api/progress/claim-code", json={})
        assert r.status_code == 422
    limited = client.post("/api/progress/claim-code", json={})
    assert limited.status_code == 429
    gw._RATE_BUCKETS.clear()


def test_global_rate_limit_db_path_blocks_when_counter_exceeded(monkeypatch: pytest.MonkeyPatch) -> None:
    import api.index as gw

    monkeypatch.setenv("RATE_LIMIT_ENABLED", "true")
    monkeypatch.setenv("GLOBAL_RATE_LIMIT_DB", "true")
    monkeypatch.setattr(gw, "check_global_rate_limit", lambda key, limit, win: False)
    r = client.post("/api/progress/claim-code", json={})
    assert r.status_code == 429


def test_frontend_apps_hygiene_and_web_exam_isolation() -> None:
    from pathlib import Path

    apps_dir = Path(__file__).resolve().parents[1] / "apps"
    forbidden_exts = {".mp3", ".mp4", ".wav", ".ogg", ".m4a", ".webm"}
    for f in apps_dir.rglob("*"):
        if f.is_file():
            assert f.suffix.lower() not in forbidden_exts, f"Forbidden media in apps/: {f}"
            assert f.name != "questions.js", f"Forbidden question bank in apps/: {f}"
            if f.suffix.lower() in {".html", ".js"}:
                src = f.read_text(encoding="utf-8")
                for removed in ("bindFullscreen", "data-fullscreen-btn", "combo-dialog", "COMBO_CACHE_KEY", "sea-storm.mp4"):
                    assert removed not in src, f"Removed feature '{removed}' found in {f}"

    gear_src = (apps_dir / "shared-ui" / "gear-dial.js").read_text(encoding="utf-8")
    assert "motion.js" not in gear_src and "ambient-audio-bar.js" not in gear_src

    exam_files = list((apps_dir / "web-exam").glob("*"))
    assert len(exam_files) >= 2
    for f in exam_files:
        text = f.read_text(encoding="utf-8")
        for forbidden_ref in ("ambient-audio-bar", "motion.js", "web-study", "web-studio", "portal.js"):
            assert forbidden_ref not in text, f"web-exam isolation violated by '{forbidden_ref}' in {f}"
