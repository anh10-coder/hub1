"""Vietnamese THPT 2025+ question parser supporting raw text, .txt, .docx, and .pdf.

Sources:
- python-docx Document & iter_inner_content / tables: https://python-docx.readthedocs.io/en/latest/
- pypdf PdfReader & page.extract_text(): https://pypdf.readthedocs.io/en/stable/user/extract-text.html
"""

from __future__ import annotations

import re
import uuid
from io import BytesIO

from pydantic import ValidationError

from contracts.hub_contracts import (
    ImportLineError,
    ImportParseResult,
    QuestionFullForStudy,
)

_SECTION_HEADER_RE = re.compile(r"^(?:PHẦN|PHAN)\s+(?:I|II|III|1|2|3)\b", re.IGNORECASE)
_CHAPTER_HEADER_RE = re.compile(r"^(?:Chương|Chuong|Chủ đề|Chu de|Chuyên đề|Chuyen de|Bài|Bai)\s*(.+)$", re.IGNORECASE)
_QUESTION_START_RE = re.compile(r"^(?:Câu|Cau|Question)\s+(\d+)\s*[:.)]\s*(.*)$", re.IGNORECASE)
_MCQ_OPT_RE = re.compile(r"^(\*?)([A-D])\s*[.):\-]\s*(.*)$")
_TF_STMT_RE = re.compile(r"^([a-d])\s*[).]\s*(.*)$")
_CORE_POINT_RE = re.compile(r"^(?:Ý cốt lõi|Y cot loi|Cốt lõi|Cot loi|Core point)\s*[:\-]\s*(.*)$", re.IGNORECASE)
_ANSWER_RE = re.compile(r"^(?:Đáp án|Dap an|ĐA|Answer|Ans)\s*[:\-]\s*(.*)$", re.IGNORECASE)
_EXPLAIN_RE = re.compile(r"^(?:Giải thích|Giai thich|Lời giải|Loi giai|Hướng dẫn|Huong dan|HD)\s*[:\-]\s*(.*)$", re.IGNORECASE)
_UNIT_RE = re.compile(r"^(?:Đơn vị|Don vi|Unit)\s*[:\-]\s*(.*)$", re.IGNORECASE)
_INLINE_TF_SUFFIX_RE = re.compile(r"\s*\((Đúng|Sai|True|False|Đ|S|T|F)\)\s*$", re.IGNORECASE)
_TF_TOKEN_RE = re.compile(
    r"(?:[a-d]\s*[-:=]?\s*)?(Đúng|Sai|True|False|Đ|S|T|F)(?![A-Za-zÀ-ỹ])",
    re.IGNORECASE,
)


def _truth_from_token(token: str) -> bool:
    return token.strip().lower() in {"đ", "đúng", "t", "true"}


def extract_numbered_lines_from_bytes(filename: str, data: bytes) -> list[tuple[int, str]]:
    """Extract (1-based line number, text) pairs from .txt, .docx, or .pdf bytes."""
    lower = filename.lower()
    if lower.endswith(".txt"):
        text = data.decode("utf-8-sig")
        return [(idx + 1, line) for idx, line in enumerate(text.splitlines())]

    if lower.endswith(".docx"):
        # Lazy import avoids loading lxml/python-docx on exam/study cold starts on Vercel.
        from docx import Document
        from docx.table import Table
        from docx.text.paragraph import Paragraph

        doc = Document(BytesIO(data))
        out: list[tuple[int, str]] = []
        line_no = 0
        for item in doc.iter_inner_content():
            if isinstance(item, Paragraph):
                line_no += 1
                out.append((line_no, item.text))
            elif isinstance(item, Table):
                for row in item.rows:
                    line_no += 1
                    cells = [c.text.strip().replace("\n", " ") for c in row.cells]
                    out.append((line_no, "| " + " | ".join(cells) + " |"))
        return out

    if lower.endswith(".pdf"):
        # Lazy import avoids loading pypdf on non-importer Vercel requests.
        from pypdf import PdfReader

        reader = PdfReader(BytesIO(data))
        out = []
        line_no = 0
        for page in reader.pages:
            page_text = page.extract_text() or ""
            for raw_line in page_text.splitlines():
                line_no += 1
                out.append((line_no, raw_line))
        return out

    raise ValueError(f"Unsupported file format '{filename}'. Allowed: .txt, .docx, .pdf")


def parse_vietnamese_questions(
    raw_text: str | list[tuple[int, str]],
    *,
    subject_id: str,
    default_chapter_tag: str = "tong-hop",
    id_prefix: str | None = None,
) -> ImportParseResult:
    """Parse Vietnamese THPT 2025+ text into validated QuestionFullForStudy items + line errors."""
    if isinstance(raw_text, str):
        numbered = [(idx + 1, line) for idx, line in enumerate(raw_text.splitlines())]
    else:
        numbered = list(raw_text)

    prefix = (id_prefix or f"{subject_id}-{uuid.uuid4().hex[:6]}").strip("-")
    questions: list[QuestionFullForStudy] = []
    errors: list[ImportLineError] = []
    current_chapter = default_chapter_tag.strip() or "tong-hop"

    blocks: list[tuple[int, str, str, list[tuple[int, str]]]] = []
    active_block: tuple[int, str, str, list[tuple[int, str]]] | None = None

    for line_no, raw in numbered:
        stripped = raw.strip()
        if not stripped:
            continue

        q_match = _QUESTION_START_RE.match(stripped)
        if q_match:
            if active_block is not None:
                blocks.append(active_block)
            q_num = q_match.group(1)
            first_text = q_match.group(2).strip()
            body: list[tuple[int, str]] = [(line_no, first_text)] if first_text else []
            active_block = (line_no, q_num, current_chapter, body)
            continue

        if _SECTION_HEADER_RE.match(stripped):
            if active_block is not None:
                blocks.append(active_block)
                active_block = None
            continue

        chap_match = _CHAPTER_HEADER_RE.match(stripped)
        if chap_match and active_block is None:
            chap_val = stripped.strip()
            current_chapter = chap_val[:128]
            continue

        if active_block is None:
            errors.append(
                ImportLineError(
                    line=line_no,
                    message="Dòng nằm ngoài khối câu hỏi (thiếu tiêu đề 'Câu X:')",
                    snippet=stripped[:120],
                )
            )
        else:
            active_block[3].append((line_no, stripped))

    if active_block is not None:
        blocks.append(active_block)

    for seq_idx, (start_line, q_num, block_chapter, body_lines) in enumerate(blocks, start=1):
        q, block_errors = _parse_single_block(
            seq_idx=seq_idx,
            start_line=start_line,
            q_num=q_num,
            subject_id=subject_id,
            chapter_tag=block_chapter,
            id_prefix=prefix,
            body_lines=body_lines,
        )
        if block_errors:
            errors.extend(block_errors)
        elif q is not None:
            questions.append(q)

    return ImportParseResult(questions=questions, errors=errors)


def _parse_single_block(
    *,
    seq_idx: int,
    start_line: int,
    q_num: str,
    subject_id: str,
    chapter_tag: str,
    id_prefix: str,
    body_lines: list[tuple[int, str]],
) -> tuple[QuestionFullForStudy | None, list[ImportLineError]]:
    errs: list[ImportLineError] = []
    prompt_lines: list[str] = []
    mcq_opts: list[tuple[int, str, str, bool]] = []  # (line, letter, text, starred)
    tf_stmts: list[tuple[int, str, str, bool | None]] = []  # (line, key, text, inline_flag)

    core_point: str = ""
    core_line: int | None = None
    ans_raw: str = ""
    ans_line: int | None = None
    explain_parts: list[str] = []
    unit: str | None = None
    in_explain = False

    for idx, (line_no, text) in enumerate(body_lines):
        m_core = _CORE_POINT_RE.match(text)
        if m_core:
            in_explain = False
            core_line = line_no
            core_point = m_core.group(1).strip()
            continue

        m_ans = _ANSWER_RE.match(text)
        if m_ans:
            in_explain = False
            ans_line = line_no
            ans_raw = m_ans.group(1).strip()
            continue

        m_exp = _EXPLAIN_RE.match(text)
        if m_exp:
            in_explain = True
            first_exp = m_exp.group(1).strip()
            if first_exp:
                explain_parts.append(first_exp)
            continue

        m_unit = _UNIT_RE.match(text)
        if m_unit:
            in_explain = False
            unit = m_unit.group(1).strip() or None
            continue

        m_opt = _MCQ_OPT_RE.match(text)
        if m_opt and not (idx == 0 and line_no == start_line):
            in_explain = False
            starred = m_opt.group(1) == "*"
            letter = m_opt.group(2)
            opt_text = m_opt.group(3).strip()
            if not opt_text:
                errs.append(
                    ImportLineError(
                        line=line_no,
                        message=f"Phương án {letter} bị bỏ trống nội dung",
                        snippet=text[:120],
                    )
                )
            mcq_opts.append((line_no, letter, opt_text, starred))
            continue

        m_tf = _TF_STMT_RE.match(text)
        if m_tf and not (idx == 0 and line_no == start_line):
            in_explain = False
            key = m_tf.group(1)
            stmt_body = m_tf.group(2).strip()
            inline_flag: bool | None = None
            m_suf = _INLINE_TF_SUFFIX_RE.search(stmt_body)
            if m_suf:
                inline_flag = _truth_from_token(m_suf.group(1))
                stmt_body = stmt_body[: m_suf.start()].strip()
            if not stmt_body:
                errs.append(
                    ImportLineError(
                        line=line_no,
                        message=f"Mệnh đề {key}) bị bỏ trống nội dung",
                        snippet=text[:120],
                    )
                )
            tf_stmts.append((line_no, key, stmt_body, inline_flag))
            continue

        if in_explain:
            explain_parts.append(text)
        elif not mcq_opts and not tf_stmts and core_line is None and ans_line is None:
            prompt_lines.append(text)
        else:
            errs.append(
                ImportLineError(
                    line=line_no,
                    message="Dòng không khớp cú pháp phương án hoặc trường dữ liệu câu hỏi",
                    snippet=text[:120],
                )
            )

    prompt = "\n".join(prompt_lines).strip()
    if not prompt:
        errs.append(
            ImportLineError(
                line=start_line,
                message=f"Câu {q_num} thiếu nội dung câu dẫn (prompt)",
                snippet=f"Câu {q_num}",
            )
        )

    if not core_point:
        errs.append(
            ImportLineError(
                line=core_line or start_line,
                message=f"Câu {q_num} thiếu trường bắt buộc 'Ý cốt lõi:'",
                snippet=prompt[:120] or f"Câu {q_num}",
            )
        )

    if mcq_opts and tf_stmts:
        errs.append(
            ImportLineError(
                line=tf_stmts[0][0],
                message=f"Câu {q_num} trộn lẫn cả phương án A-D (Phần I) và ý a-d (Phần II)",
                snippet=tf_stmts[0][2][:120],
            )
        )
        return None, errs

    qid = f"{id_prefix}-q{seq_idx:03d}"
    explanation = "\n".join(explain_parts).strip()

    if mcq_opts:
        if len(mcq_opts) != 4 or [o[1] for o in mcq_opts] != ["A", "B", "C", "D"]:
            errs.append(
                ImportLineError(
                    line=mcq_opts[0][0],
                    message=f"Câu {q_num} Phần I phải có đúng 4 phương án theo thứ tự A, B, C, D",
                    snippet=", ".join(o[1] for o in mcq_opts),
                )
            )
        correct_idx: int | None = None
        starred_indices = [i for i, o in enumerate(mcq_opts) if o[3]]
        if len(starred_indices) == 1:
            correct_idx = starred_indices[0]
        elif len(starred_indices) > 1:
            errs.append(
                ImportLineError(
                    line=mcq_opts[starred_indices[1]][0],
                    message=f"Câu {q_num} đánh dấu '*' nhiều hơn 1 đáp án đúng",
                    snippet=mcq_opts[starred_indices[1]][2][:120],
                )
            )

        if ans_raw:
            letter_up = ans_raw.strip().upper()
            if letter_up not in {"A", "B", "C", "D"}:
                errs.append(
                    ImportLineError(
                        line=ans_line or start_line,
                        message=f"Đáp án Phần I không hợp lệ '{ans_raw}' (chỉ nhận A, B, C, D)",
                        snippet=ans_raw[:120],
                    )
                )
            else:
                correct_idx = ["A", "B", "C", "D"].index(letter_up)

        if correct_idx is None:
            errs.append(
                ImportLineError(
                    line=ans_line or start_line,
                    message=f"Câu {q_num} Phần I thiếu 'Đáp án: A/B/C/D' hoặc dấu '*'",
                    snippet=prompt[:120],
                )
            )

        if errs:
            return None, errs

        return (
            _build_validated(
                errs,
                start_line,
                id=qid,
                subject_id=subject_id,
                question_type="part1_mcq",
                chapter_tag=chapter_tag,
                prompt=prompt,
                options=[o[2] for o in mcq_opts],
                core_point=core_point,
                explanation=explanation,
                correct_index=correct_idx,
            ),
            errs,
        )

    if tf_stmts:
        if len(tf_stmts) != 4 or [s[1] for s in tf_stmts] != ["a", "b", "c", "d"]:
            errs.append(
                ImportLineError(
                    line=tf_stmts[0][0],
                    message=f"Câu {q_num} Phần II phải có đúng 4 ý theo thứ tự a, b, c, d",
                    snippet=", ".join(s[1] for s in tf_stmts),
                )
            )

        flags: list[bool] = []
        if all(s[3] is not None for s in tf_stmts):
            flags = [bool(s[3]) for s in tf_stmts]
        elif ans_raw:
            tokens = _TF_TOKEN_RE.findall(ans_raw)
            if len(tokens) != 4:
                errs.append(
                    ImportLineError(
                        line=ans_line or start_line,
                        message=f"Đáp án Phần II phải gồm đúng 4 giá trị Đúng/Sai (nhận được {len(tokens)})",
                        snippet=ans_raw[:120],
                    )
                )
            else:
                flags = [_truth_from_token(tok) for tok in tokens]
        else:
            errs.append(
                ImportLineError(
                    line=start_line,
                    message=f"Câu {q_num} Phần II thiếu đáp án Đúng/Sai cho đủ 4 ý a, b, c, d",
                    snippet=prompt[:120],
                )
            )

        if errs:
            return None, errs

        return (
            _build_validated(
                errs,
                start_line,
                id=qid,
                subject_id=subject_id,
                question_type="part2_tf4",
                chapter_tag=chapter_tag,
                prompt=prompt,
                statements=[s[2] for s in tf_stmts],
                core_point=core_point,
                explanation=explanation,
                correct_flags=flags,
            ),
            errs,
        )

    # Otherwise: Part III (short answer)
    accepted = [part.strip() for part in re.split(r"[|;]", ans_raw) if part.strip()] if ans_raw else []
    if not accepted:
        errs.append(
            ImportLineError(
                line=ans_line or start_line,
                message=f"Câu {q_num} Phần III (trả lời ngắn) thiếu 'Đáp án:'",
                snippet=prompt[:120],
            )
        )
    if errs:
        return None, errs

    return (
        _build_validated(
            errs,
            start_line,
            id=qid,
            subject_id=subject_id,
            question_type="part3_short",
            chapter_tag=chapter_tag,
            prompt=prompt,
            unit=unit,
            core_point=core_point,
            explanation=explanation,
            accepted_answers=accepted,
        ),
        errs,
    )


def _build_validated(
    errs: list[ImportLineError],
    line_no: int,
    **kwargs: object,
) -> QuestionFullForStudy | None:
    try:
        return QuestionFullForStudy(**kwargs)  # type: ignore[arg-type]
    except ValidationError as exc:
        errs.append(
            ImportLineError(
                line=line_no,
                message=exc.errors()[0]["msg"],
                snippet=str(kwargs.get("prompt", ""))[:120],
            )
        )
        return None
