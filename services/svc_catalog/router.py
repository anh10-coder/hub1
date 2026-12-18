"""Catalog service router: GET /api/subjects with real question counts & has_content flag.

Sources:
- FastAPI APIRouter: https://fastapi.tiangolo.com/tutorial/bigger-applications/
- Psycopg 3 dict_row: https://www.psycopg.org/psycopg3/docs/advanced/rows.html
"""

from __future__ import annotations

import hashlib
import json
import os
import time

from fastapi import APIRouter, Request, Response, status
from psycopg.rows import dict_row

from contracts.hub_contracts import SubjectSummary
from databases.connection import get_connection

router = APIRouter(prefix="/api", tags=["catalog"])

# shortcut: in-memory TTL cache for V1 Vercel serverless to avoid repeated cold DB round-trips;
# move to Vercel Runtime Cache / Redis when scaling across many concurrent instances.
_CACHE_ENTRY: dict[str, object] = {"loader_id": 0, "expires_at": 0.0, "data": None, "etag": ""}
_CACHE_CONTROL = "public, max-age=60, stale-while-revalidate=300"


def invalidate_catalog_cache() -> None:
    _CACHE_ENTRY["expires_at"] = 0.0
    _CACHE_ENTRY["data"] = None
    _CACHE_ENTRY["etag"] = ""


def _cache_ttl() -> float:
    try:
        return max(0.0, float(os.getenv("API_TTL_CACHE_SECONDS", "60")))
    except ValueError:
        return 60.0


def _fetch_subject_rows() -> list[dict[str, object]]:
    query = """
        SELECT
            s.id AS slug,
            s.name,
            s.subtitle,
            s.icon,
            s.accent,
            COUNT(q.id)::int AS question_count
        FROM content.subjects s
        LEFT JOIN content.questions q
            ON q.subject_id = s.id AND q.is_published = TRUE
        WHERE s.is_active = TRUE
        GROUP BY s.id, s.name, s.subtitle, s.icon, s.accent, s.sort_order
        ORDER BY s.sort_order ASC, s.id ASC
    """
    with get_connection("content") as conn, conn.cursor(row_factory=dict_row) as cur:
        cur.execute(query)
        return list(cur.fetchall())


def get_cached_subjects() -> tuple[list[SubjectSummary], str]:
    now = time.monotonic()
    ttl = _cache_ttl()
    loader_id = id(_fetch_subject_rows)
    if (
        ttl > 0
        and _CACHE_ENTRY["data"] is not None
        and _CACHE_ENTRY["loader_id"] == loader_id
        and now < float(_CACHE_ENTRY["expires_at"])
    ):
        return _CACHE_ENTRY["data"], str(_CACHE_ENTRY["etag"])  # type: ignore[return-value]

    rows = _fetch_subject_rows()
    items = [
        SubjectSummary(
            slug=str(row["slug"]),
            name=str(row["name"]),
            subtitle=str(row.get("subtitle") or ""),
            icon=str(row.get("icon") or ""),
            accent=str(row.get("accent") or "#60a5fa"),
            question_count=int(row["question_count"]),
            has_content=int(row["question_count"]) > 0,
        )
        for row in rows
    ]
    digest = hashlib.sha256(
        json.dumps([i.model_dump() for i in items], sort_keys=True, separators=(",", ":")).encode("utf-8")
    ).hexdigest()[:16]
    etag = f'W/"{digest}"'
    if ttl > 0:
        _CACHE_ENTRY["loader_id"] = loader_id
        _CACHE_ENTRY["expires_at"] = now + ttl
        _CACHE_ENTRY["data"] = items
        _CACHE_ENTRY["etag"] = etag
    return items, etag


@router.get("/subjects", response_model=list[SubjectSummary])
def list_subjects(request: Request, response: Response) -> list[SubjectSummary] | Response:
    items, etag = get_cached_subjects()
    response.headers["Cache-Control"] = _CACHE_CONTROL
    response.headers["ETag"] = etag
    if request.headers.get("if-none-match") == etag:
        return Response(status_code=status.HTTP_304_NOT_MODIFIED, headers={"ETag": etag, "Cache-Control": _CACHE_CONTROL})
    return items
