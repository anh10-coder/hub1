# AGENTS.md — HUB v2 Hard Architectural Rules

This repository is **HUB v2 — Cổng Luyện Đề Cương & Thi Trực Tuyến (Grade 12)** running on the zero-cost 3-service stack:
- **GitHub Pages:** `apps/` (HTML5 + CSS + ES Modules JS)
- **Vercel (Python 3.12 Serverless):** `services/` + `api/index.py` (FastAPI + Pydantic v2)
- **Supabase:** PostgreSQL (3 isolated schemas) + Storage (4 dedicated buckets)

Every coding agent and contributor MUST obey the rules below without exception.

---

## 1. Strict 4-Zone Isolation

The repository is split into 4 isolated zones plus 1 shared contract package:

- `apps/` — Static frontend apps (`web-portal`, `web-study`, `web-exam`, `web-studio`, `shared-ui`).
- `services/` — Backend domain routers (`svc_catalog`, `svc_question_bank`, `svc_exam_engine`, `svc_learning`, `svc_importer`) mounted via `api/index.py`.
- `databases/` — PostgreSQL DDL schemas (`sql/`) and schema-scoped connection factory (`connection.py`).
- `storage/` — Object storage adapter (`adapter.py`) and local upload scripts (`scripts/`).
- `contracts/` — Shared Pydantic v2 data contracts (`hub_contracts`).

**Hard isolation rules:**
1. **NO cross-zone internal imports** between `apps/`, `services/`, `databases/`, and `storage/`.
2. Every cross-boundary data shape MUST live in `contracts/hub_contracts/`.
3. Every cross-boundary endpoint, credential, or connection string MUST come from `.env` (backend) or `apps/shared-ui/config.js` (public frontend URLs only).
4. Inside `services/`, individual services (`svc_*`) MUST NOT import each other's internal modules.
5. `contracts/` MUST stay pure (Pydantic v2 + stdlib only) with zero imports from `apps/`, `services/`, `databases/`, or `storage/`.

---

## 2. Frontend Hygiene (`apps/`)

- **NO exam or question-bank files** (`questions.js`, raw JSON banks, hardcoded quiz payloads) in `apps/`.
- **NO heavy media files** (`.mp3`, `.mp4`, `.wav`, large images/videos) in `apps/` or Git. Serve media from Supabase Storage (`ambient-media`, `exam-assets`) via `STORAGE_CDN_URL` or signed URLs.
- **NO answer keys in online exam responses or client bundles.** Live exams MUST only receive `QuestionPublicForExam` (never `correct_index`, `correct_flags`, `accepted_answers`, `core_point`, or `explanation`).

---

## 3. Database 3-Schema Isolation (`databases/`)

- PostgreSQL is partitioned into 3 logical schemas with 3 independent environment variables:
  - `content` → `DB_CONTENT_URL`
  - `exam` → `DB_EXAM_URL`
  - `progress` → `DB_PROGRESS_URL`
- **FORBIDDEN:** Cross-schema `FOREIGN KEY` constraints (`REFERENCES`) between `content`, `exam`, and `progress`. Cross-domain IDs (`subject_id`, `question_id`, `student_id`) are stored as plain keys without cross-schema FKs so each schema can later move to its own physical database without DDL rewrites.

---

## 4. Storage Security (`storage/`)

- Only the 4 designated buckets are permitted: `exam-assets`, `ambient-media`, `raw-uploads`, `exports`.
- Database records and contracts store **only** `{bucket, asset_key}` — never full signed URLs or raw binary data.
- Every upload/read MUST enforce bucket allowlist, MIME type allowlist, and path-traversal rejection.

---

## 5. Ponytail Decision Ladder (Default: `full`)

Follow the smallest complete change that solves the task:
1. Skip unrequested features, abstractions, wrappers, and "for later" scaffolding.
2. Prefer stdlib / platform features / existing installed dependencies over adding new packages.
3. Keep files short, readable, and directly editable.
4. **NEVER cut:** trust-boundary validation, answer-leak prevention, CORS/MIME/path-traversal security, anti-data-loss error handling, or minimal verification tests.

---

## 6. Mandatory `# shortcut:` Debt Tracking

Any temporary V1 consolidation made for the free tier MUST carry an inline comment formatted as:

```python
# shortcut: <the limit>, <how/when to split or upgrade later>
```

Examples required in V1:
- Mounting all 5 service routers into one FastAPI gateway in `api/index.py` on Vercel.
- Polling every 3 seconds in `web-exam` / `svc_exam_engine` instead of WebSockets.
- Pointing `DB_CONTENT_URL`, `DB_EXAM_URL`, `DB_PROGRESS_URL` to 3 schemas inside one Supabase PostgreSQL instance.

Run `/ponytail-debt` periodically to audit and retire shortcuts when scaling.
