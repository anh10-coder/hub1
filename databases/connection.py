"""Isolated 3-schema PostgreSQL connection manager (content / exam / progress).

Source:
- Psycopg 3 connection & SQL identifier composition: https://www.psycopg.org/psycopg3/docs/basic/usage.html
"""

from __future__ import annotations

import os
from collections.abc import Iterator
from contextlib import contextmanager
from typing import Literal

import psycopg
from psycopg import sql

DBDomain = Literal["content", "exam", "progress"]

# shortcut: V1 free tier points all 3 DB_*_URL vars to 3 schemas in one Supabase Postgres instance;
# split them into 3 separate Postgres instances later by changing only .env without touching code.
_ENV_MAP: dict[DBDomain, str] = {
    "content": "DB_CONTENT_URL",
    "exam": "DB_EXAM_URL",
    "progress": "DB_PROGRESS_URL",
}


def get_database_url(domain: DBDomain) -> str:
    if domain not in _ENV_MAP:
        raise ValueError(f"Unknown database domain: {domain!r}")
    env_name = _ENV_MAP[domain]
    url = os.getenv(env_name, "").strip()
    if not url:
        raise RuntimeError(f"Missing required environment variable: {env_name}")
    return url


@contextmanager
def get_connection(domain: DBDomain) -> Iterator[psycopg.Connection]:
    """Open a psycopg3 connection locked to a single schema search_path."""
    dsn = get_database_url(domain)
    # Disable prepared statements for Supabase PgBouncer transaction pooler (:6543) compatibility.
    conn = psycopg.connect(dsn, prepare_threshold=None)
    try:
        # Lock search_path via allowlisted Identifier and commit so callers don't inherit an open tx.
        with conn.cursor() as cur:
            cur.execute(sql.SQL("SET search_path TO {}").format(sql.Identifier(domain)))
        conn.commit()
        yield conn
    finally:
        conn.close()


def check_global_rate_limit(bucket_key: str, limit: int, window_seconds: int = 60) -> bool:
    """Atomic fixed-window counter in `progress.rate_limits`. Returns True if allowed."""
    query = """
        INSERT INTO progress.rate_limits (bucket_key, hits, window_started_at)
        VALUES (%s, 1, NOW())
        ON CONFLICT (bucket_key) DO UPDATE SET
            hits = CASE
                WHEN progress.rate_limits.window_started_at <= NOW() - make_interval(secs => %s)
                THEN 1
                ELSE progress.rate_limits.hits + 1
            END,
            window_started_at = CASE
                WHEN progress.rate_limits.window_started_at <= NOW() - make_interval(secs => %s)
                THEN NOW()
                ELSE progress.rate_limits.window_started_at
            END
        RETURNING hits
    """
    with get_connection("progress") as conn, conn.cursor() as cur:
        cur.execute(query, (bucket_key, window_seconds, window_seconds))
        hits = int(cur.fetchone()[0])  # type: ignore[index]
        conn.commit()
    return hits <= limit
