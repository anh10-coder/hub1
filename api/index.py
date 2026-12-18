"""Vercel Python Serverless FastAPI gateway entrypoint.

Sources:
- FastAPI on Vercel: https://vercel.com/docs/frameworks/backend/fastapi
- FastAPI APIRouter: https://fastapi.tiangolo.com/tutorial/bigger-applications/
- FastAPI CORSMiddleware: https://fastapi.tiangolo.com/tutorial/cors/
"""

from __future__ import annotations

import os
import sys
import time
from collections import defaultdict, deque
from pathlib import Path

from datetime import datetime, timezone
from fastapi import FastAPI, Query, Request, Response
from fastapi.middleware.cors import CORSMiddleware
from fastapi.middleware.gzip import GZipMiddleware
from fastapi.responses import JSONResponse

ROOT_DIR = Path(__file__).resolve().parents[1]
if str(ROOT_DIR) not in sys.path:
    sys.path.insert(0, str(ROOT_DIR))

# Load local .env if present (dev only; Vercel injects env vars directly without .env).
_ENV_FILE = ROOT_DIR / ".env"
if _ENV_FILE.is_file():
    for _raw in _ENV_FILE.read_text(encoding="utf-8").splitlines():
        _line = _raw.strip()
        if _line and not _line.startswith("#") and "=" in _line:
            _k, _v = _line.split("=", 1)
            os.environ.setdefault(_k.strip(), _v.strip().strip("\"'"))

from databases.connection import check_global_rate_limit
from services.svc_catalog.router import get_cached_subjects, invalidate_catalog_cache, router as catalog_router
from services.svc_exam_engine.router import router as exam_engine_router
from services.svc_importer.auth import auth_router as studio_auth_router
from services.svc_importer.router import router as importer_router
from services.svc_learning.router import list_wrong_bank, router as learning_router
from services.svc_question_bank.router import router as question_bank_router

_DEFAULT_DEV_ORIGINS = "http://localhost:5500,http://127.0.0.1:5500"
_ALLOWED_ORIGINS = [
    o for o in (x.strip().rstrip("/") for x in os.getenv("FRONTEND_ORIGINS", _DEFAULT_DEV_ORIGINS).split(","))
    if o and o != "*"
]

app = FastAPI(title="HUB v2 API Gateway", version="2.0.0-alpha")

app.add_middleware(GZipMiddleware, minimum_size=500)
app.add_middleware(
    CORSMiddleware,
    allow_origins=_ALLOWED_ORIGINS,
    allow_credentials=True,
    allow_methods=["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
    allow_headers=["Authorization", "Content-Type", "If-None-Match"],
    expose_headers=["ETag"],
)

# shortcut: V1 uses global Postgres rate limiting (progress.rate_limits) on sensitive auth/sync routes
# and in-memory per-instance limits on hot public routes; move all edge throttling to Vercel WAF/Upstash later.
_RATE_BUCKETS: dict[str, deque[float]] = defaultdict(deque)
_RATE_WINDOW_SECONDS = 60.0
_GLOBAL_RATE_PREFIXES = ("/api/admin/", "/api/studio/auth/", "/api/progress/claim-code", "/api/progress/transfer-code")
_RATE_LIMIT_RULES: tuple[tuple[str, int], ...] = (
    ("/api/admin/", 30),
    ("/api/studio/auth/", 20),
    ("/api/progress/claim-code", 15),
    ("/api/progress/transfer-code", 20),
    ("/api/rooms/", 60),
    ("/api/attempts/", 60),
)


async def _dispatch_with_cache_invalidation(request: Request, call_next):
    res = await call_next(request)
    if request.method in ("POST", "PATCH", "DELETE") and request.url.path.startswith("/api/admin/questions") and res.status_code < 400:
        invalidate_catalog_cache()
    return res


@app.middleware("http")
async def rate_limit_middleware(request: Request, call_next):
    if os.getenv("RATE_LIMIT_ENABLED", "true").lower() == "false" or request.method == "OPTIONS":
        return await _dispatch_with_cache_invalidation(request, call_next)
    path = request.url.path
    limit = next((cap for prefix, cap in _RATE_LIMIT_RULES if path.startswith(prefix)), 120)
    client_ip = (request.headers.get("x-forwarded-for") or (request.client.host if request.client else "local")).split(",")[0].strip()
    bucket_key = f"{client_ip}:{path.split('/')[2] if path.count('/') >= 2 else 'root'}"

    use_global_db = os.getenv(
        "GLOBAL_RATE_LIMIT_DB",
        "true" if os.getenv("APP_ENV") == "production" else "false",
    ).lower() == "true"
    if any(path.startswith(p) for p in _GLOBAL_RATE_PREFIXES) and use_global_db:
        try:
            if not check_global_rate_limit(bucket_key, limit, int(_RATE_WINDOW_SECONDS)):
                return JSONResponse(status_code=429, content={"detail": "Quá nhiều yêu cầu, vui lòng thử lại sau giây lát."})
            return await _dispatch_with_cache_invalidation(request, call_next)
        except Exception:
            # Fallback to in-memory limiter if DB is temporarily unreachable
            pass

    now = time.monotonic()
    q = _RATE_BUCKETS[bucket_key]
    while q and now - q[0] > _RATE_WINDOW_SECONDS:
        q.popleft()
    if len(q) >= limit:
        return JSONResponse(status_code=429, content={"detail": "Quá nhiều yêu cầu, vui lòng thử lại sau giây lát."})
    q.append(now)
    return await _dispatch_with_cache_invalidation(request, call_next)

# shortcut: V1 free tier mounts all 5 service routers into a single FastAPI gateway on Vercel;
# split each svc_* into its own deployment or Vercel Service when traffic/team boundaries require it.
app.include_router(catalog_router)
app.include_router(question_bank_router)
app.include_router(exam_engine_router)
app.include_router(learning_router)
app.include_router(importer_router)
app.include_router(studio_auth_router)


@app.get("/api/bootstrap", tags=["system"])
def bootstrap_portal(
    response: Response,
    device_session_id: str | None = Query(default=None, min_length=4, max_length=128),
) -> dict[str, object]:
    """Single round-trip startup payload combining catalog subjects and optional device wrong-bank."""
    subjects, etag = get_cached_subjects()
    wrong_items = []
    if device_session_id:
        try:
            wrong_items = [item.model_dump(mode="json") for item in list_wrong_bank(device_session_id)]
        except Exception:
            wrong_items = []
    response.headers["ETag"] = etag
    response.headers["Cache-Control"] = "private, max-age=15" if device_session_id else "public, max-age=60"
    return {
        "subjects": [s.model_dump() for s in subjects],
        "wrong_bank": wrong_items,
        "server_now": datetime.now(timezone.utc).isoformat(),
    }


@app.get("/api/health", tags=["system"])
def health() -> dict[str, object]:
    return {
        "status": "ok",
        "version": "2.0.0-alpha",
        "services": [
            "svc_catalog",
            "svc_question_bank",
            "svc_exam_engine",
            "svc_learning",
            "svc_importer",
        ],
        "db_env_configured": {
            "content": bool(os.getenv("DB_CONTENT_URL", "").strip()),
            "exam": bool(os.getenv("DB_EXAM_URL", "").strip()),
            "progress": bool(os.getenv("DB_PROGRESS_URL", "").strip()),
        },
    }
