"""Importer service router: parse pasted Vietnamese text or .txt / .docx / .pdf files.

Sources:
- FastAPI UploadFile & Form: https://fastapi.tiangolo.com/tutorial/request-forms-and-files/
"""

from __future__ import annotations

from typing import Annotated

from fastapi import APIRouter, File, Form, HTTPException, Request, UploadFile, status

from contracts.hub_contracts import (
    STUDIO_COOKIE_NAME,
    ImportParseResult,
    ImportTextRequest,
    verify_studio_jwt,
)

from .parser import extract_numbered_lines_from_bytes, parse_vietnamese_questions

router = APIRouter(prefix="/api/importer", tags=["importer"])

_MAX_UPLOAD_BYTES = 4 * 1024 * 1024  # 4 MB (under Vercel's 4.5 MB Serverless body cap)


def _require_studio_session(request: Request) -> None:
    if not verify_studio_jwt(request.cookies.get(STUDIO_COOKIE_NAME)):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Studio 2FA session required",
        )


@router.post("/parse-text", response_model=ImportParseResult)
def parse_pasted_text(req: ImportTextRequest, request: Request) -> ImportParseResult:
    _require_studio_session(request)
    return parse_vietnamese_questions(
        req.raw_text,
        subject_id=req.subject_id,
        default_chapter_tag=req.default_chapter_tag,
        id_prefix=req.id_prefix,
    )


@router.post("/parse-file", response_model=ImportParseResult)
async def parse_uploaded_file(
    request: Request,
    file: Annotated[UploadFile, File()],
    subject_id: Annotated[str, Form(min_length=1, max_length=64)],
    default_chapter_tag: Annotated[str, Form(min_length=1, max_length=128)] = "tong-hop",
    id_prefix: Annotated[str | None, Form(max_length=64)] = None,
) -> ImportParseResult:
    _require_studio_session(request)
    filename = (file.filename or "").strip()
    if not filename:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Missing filename")

    raw_bytes = await file.read(_MAX_UPLOAD_BYTES + 1)
    if not raw_bytes:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Uploaded file is empty")
    if len(raw_bytes) > _MAX_UPLOAD_BYTES:
        raise HTTPException(
            status_code=status.HTTP_413_CONTENT_TOO_LARGE,
            detail="File exceeds 4 MB serverless limit",
        )

    try:
        numbered_lines = extract_numbered_lines_from_bytes(filename, raw_bytes)
    except UnicodeDecodeError as exc:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Text file must be UTF-8 encoded",
        ) from exc
    except ValueError as exc:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc)) from exc
    except Exception as exc:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Failed to read '{filename}': {exc}",
        ) from exc

    return parse_vietnamese_questions(
        numbered_lines,
        subject_id=subject_id,
        default_chapter_tag=default_chapter_tag,
        id_prefix=id_prefix,
    )
