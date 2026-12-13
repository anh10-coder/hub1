"""Local CLI script: upload migration/legacy-media/ to Supabase bucket `ambient-media`
and write `media-manifest.json`.

Usage:
    python storage/scripts/upload_legacy_media.py [--dry-run]
"""

from __future__ import annotations

import argparse
import json
import mimetypes
import os
import sys
from pathlib import Path

ROOT_DIR = Path(__file__).resolve().parents[2]
if str(ROOT_DIR) not in sys.path:
    sys.path.insert(0, str(ROOT_DIR))

from storage.adapter import (
    BUCKET_MIME_ALLOWLIST,
    SupabaseStorageAdapter,
    sanitize_asset_key,
)

TARGET_BUCKET = "ambient-media"


def _load_local_env(env_path: Path) -> None:
    if not env_path.is_file():
        return
    for raw in env_path.read_text(encoding="utf-8").splitlines():
        line = raw.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        key, value = line.split("=", 1)
        os.environ.setdefault(key.strip(), value.strip().strip("\"'"))


def collect_media_files(source_dir: Path) -> list[tuple[Path, str, str]]:
    """Return list of (local_path, asset_key, mime_type) for supported ambient media."""
    allowed_mimes = BUCKET_MIME_ALLOWLIST[TARGET_BUCKET]
    items: list[tuple[Path, str, str]] = []
    for path in sorted(source_dir.rglob("*")):
        if not path.is_file():
            continue
        mime, _ = mimetypes.guess_type(path.name)
        if not mime or mime.lower() not in allowed_mimes:
            print(f"[skip] unsupported media type: {path.relative_to(source_dir)} ({mime})")
            continue
        asset_key = sanitize_asset_key(path.relative_to(source_dir).as_posix())
        items.append((path, asset_key, mime.lower()))
    return items


def main() -> int:
    parser = argparse.ArgumentParser(description="Upload legacy media to Supabase Storage")
    parser.add_argument(
        "--source",
        type=Path,
        default=ROOT_DIR / "migration" / "legacy-media",
        help="Directory containing legacy media files",
    )
    parser.add_argument(
        "--manifest",
        type=Path,
        default=ROOT_DIR / "migration" / "legacy-data" / "media-manifest.json",
        help="Output manifest JSON path",
    )
    parser.add_argument("--dry-run", action="store_true", help="Validate without uploading")
    args = parser.parse_args()

    _load_local_env(ROOT_DIR / ".env")

    if not args.source.exists():
        print(f"Source directory not found: {args.source}", file=sys.stderr)
        return 1

    files = collect_media_files(args.source)
    adapter = None if args.dry_run else SupabaseStorageAdapter()

    manifest_entries: list[dict[str, object]] = []
    for local_path, asset_key, mime_type in files:
        data = local_path.read_bytes()
        if adapter is not None:
            adapter.upload(TARGET_BUCKET, asset_key, data, mime_type, upsert=True)
            public_url = adapter.get_public_url(TARGET_BUCKET, asset_key)
            print(f"[uploaded] {TARGET_BUCKET}/{asset_key} ({len(data)} bytes)")
        else:
            public_url = f"<SUPABASE_URL>/storage/v1/object/public/{TARGET_BUCKET}/{asset_key}"
            print(f"[dry-run] {TARGET_BUCKET}/{asset_key} ({mime_type}, {len(data)} bytes)")

        manifest_entries.append(
            {
                "bucket": TARGET_BUCKET,
                "asset_key": asset_key,
                "mime_type": mime_type,
                "size_bytes": len(data),
                "public_url": public_url,
            }
        )

    args.manifest.parent.mkdir(parents=True, exist_ok=True)
    args.manifest.write_text(
        json.dumps({"bucket": TARGET_BUCKET, "assets": manifest_entries}, indent=2, ensure_ascii=False)
        + "\n",
        encoding="utf-8",
    )
    print(f"Manifest written to {args.manifest} ({len(manifest_entries)} assets)")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
