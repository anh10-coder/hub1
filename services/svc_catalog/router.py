"""Catalog service router: GET /api/subjects with real question counts & has_content flag.

Sources:
- FastAPI APIRouter: https://fastapi.tiangolo.com/tutorial/bigger-applications/
- Psycopg 3 dict_row: https://www.psycopg.org/psycopg3/docs/advanced/rows.html
"""

from __future__ import annotations

from fastapi import APIRouter
from psycopg.rows import dict_row

from contracts.hub_contracts import SubjectSummary
from databases.connection import get_connection

router = APIRouter(prefix="/api", tags=["catalog"])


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


@router.get("/subjects", response_model=list[SubjectSummary])
def list_subjects() -> list[SubjectSummary]:
    rows = _fetch_subject_rows()
    return [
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
