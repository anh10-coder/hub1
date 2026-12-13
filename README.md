# HUB v2 — Cổng Luyện Đề Cương & Thi Trực Tuyến (Lớp 12)

Kiến trúc 4 vùng tách biệt + `contracts/` chạy trên combo 3 dịch vụ miễn phí:
- **Frontend (GitHub Pages — `apps/`):** https://anh10-coder.github.io/hub1/
- **Backend API (Vercel Python Serverless — `api/index.py`):** https://hub1-zeta.vercel.app/api/health
- **Database & Storage (Supabase):** 3 schema PostgreSQL tách biệt (`content`, `exam`, `progress`, không FK chéo) + 4 bucket (`exam-assets`, `ambient-media`, `raw-uploads`, `exports`).

## Cấu trúc 4 vùng + Contracts
- `apps/`: 4 ứng dụng thuần web (HTML5 + CSS Design Tokens + ES Modules JS): `web-portal`, `web-study`, `web-exam` (cô lập hoàn toàn), `web-studio`, và `shared-ui`.
- `services/`: 5 router FastAPI độc lập (`svc_catalog`, `svc_question_bank`, `svc_exam_engine`, `svc_learning`, `svc_importer`) mount qua `api/index.py`.
- `contracts/hub_contracts/`: Hợp đồng dữ liệu Pydantic v2 (3 dạng câu THPT 2025+: `part1_mcq`, `part2_tf4` chấm lũy tiến 0.1/0.25/0.5/1.0, `part3_short`).
- `databases/`: DDL 3 schema (`sql/`) và kết nối khóa `search_path` (`connection.py`).
- `storage/`: `StorageAdapter` + `SupabaseStorageAdapter` kiểm soát bucket/MIME/path-traversal.

## Kiểm thử local
```bash
pytest -v
```
Xem [AGENTS.md](./AGENTS.md) để nắm đầy đủ luật cách ly 4 vùng và theo dõi `# shortcut:`.
