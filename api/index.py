"""Vercel Python Serverless FastAPI gateway entrypoint.

Sources:
- FastAPI on Vercel: https://vercel.com/docs/frameworks/backend/fastapi
- FastAPI APIRouter: https://fastapi.tiangolo.com/tutorial/bigger-applications/
- FastAPI CORSMiddleware: https://fastapi.tiangolo.com/tutorial/cors/
"""

from __future__ import annotations

import os
import sys
from pathlib import Path

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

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

from services.svc_catalog.router import router as catalog_router
from services.svc_exam_engine.router import router as exam_engine_router
from services.svc_importer.router import router as importer_router
from services.svc_learning.router import router as learning_router
from services.svc_question_bank.router import router as question_bank_router

_DEFAULT_DEV_ORIGINS = "http://localhost:5500,http://127.0.0.1:5500"
_ALLOWED_ORIGINS = [
    o for o in (x.strip().rstrip("/") for x in os.getenv("FRONTEND_ORIGINS", _DEFAULT_DEV_ORIGINS).split(","))
    if o and o != "*"
]

app = FastAPI(title="HUB v2 API Gateway", version="2.0.0-alpha")

app.add_middleware(
    CORSMiddleware,
    allow_origins=_ALLOWED_ORIGINS,
    allow_credentials=True,
    allow_methods=["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
    allow_headers=["Authorization", "Content-Type"],
)

# shortcut: V1 free tier mounts all 5 service routers into a single FastAPI gateway on Vercel;
# split each svc_* into its own deployment or Vercel Service when traffic/team boundaries require it.
app.include_router(catalog_router)
app.include_router(question_bank_router)
app.include_router(exam_engine_router)
app.include_router(learning_router)
app.include_router(importer_router)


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
