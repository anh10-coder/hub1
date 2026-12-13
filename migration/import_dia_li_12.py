"""Migrate legacy Địa Lí 12 (`migration/legacy-data/dia-li-12/questions.js`) & 12 subjects
into `content.subjects` and `content.questions` (THPT 2025+ schema).

Usage:
    python migration/import_dia_li_12.py [--dry-run]
"""

from __future__ import annotations

import argparse
import base64
import json
import os
import re
import sys
from pathlib import Path

ROOT_DIR = Path(__file__).resolve().parents[1]
if str(ROOT_DIR) not in sys.path:
    sys.path.insert(0, str(ROOT_DIR))

from psycopg.types.json import Jsonb

from contracts.hub_contracts import MediaAssetRef, QuestionFullForStudy
from databases.connection import get_connection

DEFAULT_QUESTIONS_PATH = ROOT_DIR / "migration" / "legacy-data" / "dia-li-12" / "questions.js"
DEFAULT_CATALOG_PATH = ROOT_DIR / "migration" / "legacy-data" / "catalog.js"
DEFAULT_CHART_OUT_DIR = ROOT_DIR / "migration" / "legacy-media" / "exam-assets"


def _load_local_env(env_path: Path) -> None:
    if not env_path.is_file():
        return
    for raw in env_path.read_text(encoding="utf-8").splitlines():
        line = raw.strip()
        if line and not line.startswith("#") and "=" in line:
            k, v = line.split("=", 1)
            os.environ.setdefault(k.strip(), v.strip().strip("\"'"))


def parse_legacy_catalog(catalog_path: Path = DEFAULT_CATALOG_PATH) -> list[dict[str, object]]:
    """Extract the 12 subjects from legacy `subjects/catalog.js`."""
    if not catalog_path.is_file():
        return [
            {
                "id": "dia12",
                "name": "Địa Lí 12",
                "subtitle": "Tự nhiên · Kinh tế · Vùng miền",
                "icon": "🗺️",
                "accent": "#2dd4bf",
                "sort_order": 0,
            }
        ]
    raw = catalog_path.read_text(encoding="utf-8")
    pattern = re.compile(
        r'id:\s*"([^"]+)"\s*,\s*name:\s*"([^"]+)"\s*,\s*subtitle:\s*"([^"]*)"\s*,\s*icon:\s*"([^"]*)"\s*,\s*accent:\s*"([^"]*)"'
    )
    subjects: list[dict[str, object]] = []
    for idx, m in enumerate(pattern.finditer(raw)):
        subjects.append(
            {
                "id": m.group(1),
                "name": m.group(2),
                "subtitle": m.group(3),
                "icon": m.group(4),
                "accent": m.group(5),
                "sort_order": idx,
            }
        )
    return subjects


def _render_table_markdown(table: dict[str, object]) -> str:
    lines: list[str] = []
    title = str(table.get("title") or "").strip()
    unit = str(table.get("unit") or "").strip()
    if title:
        lines.append(f"**{title}**" + (f" *{unit}*" if unit else ""))
    headers = [str(h).strip() for h in (table.get("headers") or [])]  # type: ignore[union-attr]
    if headers:
        lines.append("| " + " | ".join(headers) + " |")
        lines.append("| " + " | ".join(["---"] * len(headers)) + " |")
    for row in table.get("rows") or []:  # type: ignore[union-attr]
        cells = [str(c).strip() for c in row]
        lines.append("| " + " | ".join(cells) + " |")
    source = str(table.get("source") or "").strip()
    if source:
        lines.append(source)
    return "\n".join(lines)


def _derive_core_point(explanation: str, prompt: str) -> str:
    clean_exp = explanation.strip()
    if clean_exp:
        first_sentence = re.split(r"(?<=[.!?])\s+", clean_exp, maxsplit=1)[0].strip()
        return first_sentence[:240]
    return prompt.splitlines()[-1].strip()[:240]


def load_and_transform_dia_li_12(
    questions_path: Path = DEFAULT_QUESTIONS_PATH,
    chart_out_dir: Path | None = DEFAULT_CHART_OUT_DIR,
) -> list[QuestionFullForStudy]:
    """Read legacy `dia-li-12/questions.js` and return 80 validated QuestionFullForStudy models."""
    text = questions_path.read_text(encoding="utf-8")
    match = re.search(r"window\.SUBJECT_DATA\s*=\s*(\{.*\})\s*;?\s*$", text, re.DOTALL)
    if not match:
        raise ValueError(f"Could not find window.SUBJECT_DATA JSON in {questions_path}")

    payload = json.loads(match.group(1))
    subject_id = str(payload.get("id") or "dia12")
    topics: list[str] = [str(t) for t in (payload.get("topics") or [])]
    raw_questions: list[dict[str, object]] = list(payload["questions"])

    transformed: list[QuestionFullForStudy] = []
    for idx, raw_q in enumerate(raw_questions, start=1):
        qid = f"{subject_id}-q{idx:03d}"
        topic_idx = int(raw_q.get("t", 0))  # type: ignore[arg-type]
        chapter_tag = topics[topic_idx] if 0 <= topic_idx < len(topics) else "Tổng hợp"

        prompt_parts: list[str] = []
        q_pre = str(raw_q.get("qPre") or "").strip()
        if q_pre:
            prompt_parts.append(q_pre)
        if isinstance(raw_q.get("table"), dict):
            prompt_parts.append(_render_table_markdown(raw_q["table"]))  # type: ignore[arg-type]

        media_refs: list[MediaAssetRef] = []
        img = raw_q.get("img")
        if isinstance(img, dict):
            caption = str(img.get("caption") or "").strip()
            img_source = str(img.get("source") or "").strip()
            if caption:
                prompt_parts.append(f"[Biểu đồ: {caption}]" + (f" {img_source}" if img_source else ""))
            src = str(img.get("src") or "")
            asset_key = f"{subject_id}/q{idx:03d}-chart.svg"
            if src.startswith("data:image/svg+xml;base64,") and chart_out_dir is not None:
                svg_bytes = base64.b64decode(src.split(",", 1)[1])
                out_file = chart_out_dir / asset_key
                out_file.parent.mkdir(parents=True, exist_ok=True)
                out_file.write_bytes(svg_bytes)
            media_refs.append(MediaAssetRef(bucket="exam-assets", asset_key=asset_key))

        q_main = str(raw_q.get("q") or "").strip()
        if q_main:
            prompt_parts.append(q_main)
        prompt = "\n\n".join(prompt_parts)

        explanation = str(raw_q.get("e") or "").strip()
        core_point = _derive_core_point(explanation, prompt)
        legacy_type = str(raw_q.get("type"))

        if legacy_type == "mcq":
            transformed.append(
                QuestionFullForStudy(
                    id=qid,
                    subject_id=subject_id,
                    question_type="part1_mcq",
                    chapter_tag=chapter_tag,
                    prompt=prompt,
                    media_assets=media_refs,
                    options=[str(o).strip() for o in raw_q["o"]],  # type: ignore[index]
                    core_point=core_point,
                    explanation=explanation,
                    correct_index=int(raw_q["a"]),  # type: ignore[arg-type]
                )
            )
        elif legacy_type == "tf":
            items = list(raw_q["items"])  # type: ignore[arg-type]
            transformed.append(
                QuestionFullForStudy(
                    id=qid,
                    subject_id=subject_id,
                    question_type="part2_tf4",
                    chapter_tag=chapter_tag,
                    prompt=prompt,
                    media_assets=media_refs,
                    statements=[str(it["text"]).strip() for it in items],
                    core_point=core_point,
                    explanation=explanation,
                    correct_flags=[bool(it["a"]) for it in items],
                )
            )
        elif legacy_type == "sa":
            ans_str = str(raw_q["a"]).strip()
            transformed.append(
                QuestionFullForStudy(
                    id=qid,
                    subject_id=subject_id,
                    question_type="part3_short",
                    chapter_tag=chapter_tag,
                    prompt=prompt,
                    media_assets=media_refs,
                    core_point=core_point,
                    explanation=explanation,
                    accepted_answers=[ans_str],
                )
            )
        else:
            raise ValueError(f"Unsupported legacy question type '{legacy_type}' at index {idx}")

    return transformed


def push_to_content_db(
    subjects: list[dict[str, object]],
    questions: list[QuestionFullForStudy],
) -> None:
    with get_connection("content") as conn, conn.cursor() as cur:
        for subj in subjects:
            cur.execute(
                """
                INSERT INTO content.subjects (id, name, subtitle, icon, accent, sort_order, is_active, updated_at)
                VALUES (%s, %s, %s, %s, %s, %s, TRUE, NOW())
                ON CONFLICT (id) DO UPDATE SET
                    name = EXCLUDED.name,
                    subtitle = EXCLUDED.subtitle,
                    icon = EXCLUDED.icon,
                    accent = EXCLUDED.accent,
                    sort_order = EXCLUDED.sort_order,
                    updated_at = NOW()
                """,
                (
                    subj["id"],
                    subj["name"],
                    subj["subtitle"],
                    subj["icon"],
                    subj["accent"],
                    subj["sort_order"],
                ),
            )

        for q in questions:
            pub: dict[str, object] = {}
            if q.options is not None:
                pub["options"] = q.options
            if q.statements is not None:
                pub["statements"] = q.statements
            if q.unit is not None:
                pub["unit"] = q.unit

            ans: dict[str, object] = {"numeric_tolerance": q.numeric_tolerance}
            if q.correct_index is not None:
                ans["correct_index"] = q.correct_index
            if q.correct_flags is not None:
                ans["correct_flags"] = q.correct_flags
            if q.accepted_answers is not None:
                ans["accepted_answers"] = q.accepted_answers

            cur.execute(
                """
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
                """,
                (
                    q.id,
                    q.subject_id,
                    q.question_type,
                    q.chapter_tag,
                    q.prompt,
                    Jsonb(pub),
                    Jsonb(ans),
                    q.core_point,
                    q.explanation,
                    Jsonb([m.model_dump() for m in q.media_assets]),
                ),
            )
        conn.commit()


def main() -> int:
    parser = argparse.ArgumentParser(description="Import Địa Lí 12 legacy bank into content.questions")
    parser.add_argument("--source", type=Path, default=DEFAULT_QUESTIONS_PATH)
    parser.add_argument("--dry-run", action="store_true", help="Transform & validate without DB write")
    args = parser.parse_args()

    _load_local_env(ROOT_DIR / ".env")
    subjects = parse_legacy_catalog()
    questions = load_and_transform_dia_li_12(args.source)

    counts = {
        "part1_mcq": sum(1 for q in questions if q.question_type == "part1_mcq"),
        "part2_tf4": sum(1 for q in questions if q.question_type == "part2_tf4"),
        "part3_short": sum(1 for q in questions if q.question_type == "part3_short"),
    }
    print(f"Validated {len(questions)} Địa Lí 12 questions: {counts} ({len(subjects)} subjects)")

    if args.dry_run:
        print("[dry-run] Skipping PostgreSQL write.")
        return 0

    push_to_content_db(subjects, questions)
    print("Successfully imported into content.subjects and content.questions.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
