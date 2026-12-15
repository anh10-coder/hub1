"""Storage adapter with strict bucket, MIME, and path-traversal validation.

Sources:
- Supabase Storage Public & Signed URLs: https://supabase.com/docs/guides/storage/serving/downloads
- Supabase Storage Smart CDN: https://supabase.com/docs/guides/storage/cdn/smart-cdn
"""

from __future__ import annotations

import os
import re
from abc import ABC, abstractmethod
from pathlib import Path, PurePosixPath
from urllib.parse import quote, unquote

import httpx

ALLOWED_BUCKETS: frozenset[str] = frozenset(
    {"exam-assets", "ambient-media", "raw-uploads", "exports"}
)

BUCKET_MIME_ALLOWLIST: dict[str, frozenset[str]] = {
    "exam-assets": frozenset(
        {"image/png", "image/jpeg", "image/webp", "image/gif", "image/svg+xml", "application/pdf"}
    ),
    "ambient-media": frozenset(
        {
            "audio/mpeg",
            "audio/ogg",
            "audio/mp4",
            "audio/wav",
            "audio/webm",
            "video/mp4",
            "video/webm",
            "image/jpeg",
            "image/png",
            "image/webp",
        }
    ),
    "raw-uploads": frozenset(
        {
            "application/pdf",
            "text/plain",
            "text/csv",
            "application/json",
            "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
            "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        }
    ),
    "exports": frozenset({"application/json", "text/csv", "application/pdf"}),
}

_SAFE_KEY_RE = re.compile(r"^[A-Za-z0-9][A-Za-z0-9._/-]*$")


def validate_bucket(bucket: str) -> str:
    if bucket not in ALLOWED_BUCKETS:
        raise ValueError(f"Unsupported bucket '{bucket}'. Allowed: {sorted(ALLOWED_BUCKETS)}")
    return bucket


def sanitize_asset_key(asset_key: str) -> str:
    """Reject path-traversal attempts, backslashes, URL schemes, and unsafe characters."""
    if not asset_key or len(asset_key) > 512:
        raise ValueError("asset_key must be 1..512 characters")
    decoded = unquote(asset_key)
    for candidate in (asset_key, decoded):
        if (
            "\x00" in candidate
            or "\\" in candidate
            or "://" in candidate
            or "//" in candidate
            or candidate.startswith("/")
        ):
            raise ValueError(f"Unsafe asset_key rejected: {asset_key!r}")
        if any(part in ("..", ".", "") for part in PurePosixPath(candidate).parts):
            raise ValueError(f"Path traversal rejected: {asset_key!r}")
    if not _SAFE_KEY_RE.match(asset_key):
        raise ValueError(f"Invalid characters in asset_key: {asset_key!r}")
    return asset_key


def validate_mime_type(bucket: str, mime_type: str) -> str:
    validate_bucket(bucket)
    normalized = mime_type.split(";", 1)[0].strip().lower()
    if normalized not in BUCKET_MIME_ALLOWLIST[bucket]:
        raise ValueError(f"MIME type '{normalized}' is not allowed in bucket '{bucket}'")
    return normalized


_RANGE_RE = re.compile(r"^bytes=(\d*)-(\d*)$")


def parse_byte_range(range_header: str, total_size: int) -> tuple[int, int]:
    """Parse an HTTP `Range: bytes=start-end` header into inclusive (start, end) bounds."""
    if total_size <= 0:
        raise ValueError("Cannot satisfy byte range on empty object")
    match = _RANGE_RE.match(range_header.strip())
    if not match or (not match.group(1) and not match.group(2)):
        raise ValueError(f"Invalid HTTP Range header: {range_header!r}")
    start_s, end_s = match.group(1), match.group(2)
    if not start_s:
        suffix = int(end_s)
        if suffix <= 0:
            raise ValueError("Suffix byte range must be positive")
        start = max(0, total_size - suffix)
        end = total_size - 1
    else:
        start = int(start_s)
        end = int(end_s) if end_s else total_size - 1
        end = min(end, total_size - 1)
    if start < 0 or start > end or start >= total_size:
        raise ValueError(f"Unsatisfiable byte range {start}-{end} for size {total_size}")
    return start, end


class StorageAdapter(ABC):
    """Abstract storage interface isolating callers from the concrete object store."""

    @abstractmethod
    def upload(
        self,
        bucket: str,
        asset_key: str,
        data: bytes,
        mime_type: str,
        *,
        upsert: bool = True,
        cache_control: int = 604800,
    ) -> str:
        """Upload raw bytes and return the validated asset_key."""

    @abstractmethod
    def delete(self, bucket: str, asset_key: str) -> None:
        """Delete an object from the given bucket."""

    @abstractmethod
    def get_public_url(self, bucket: str, asset_key: str) -> str:
        """Return the public CDN URL for an object in a public bucket."""

    @abstractmethod
    def create_signed_url(self, bucket: str, asset_key: str, expires_in: int = 3600) -> str:
        """Return a time-limited signed URL for a private bucket object."""

    @abstractmethod
    def read_range(
        self, bucket: str, asset_key: str, range_header: str | None = None
    ) -> tuple[bytes, int, int, int]:
        """Read full or partial bytes returning (chunk, start, end, total_size) for HTTP 206 streaming."""


class SupabaseStorageAdapter(StorageAdapter):
    """Supabase Storage REST API adapter using httpx (zero supabase-py bloat)."""

    def __init__(
        self,
        supabase_url: str | None = None,
        service_role_key: str | None = None,
        timeout: float = 30.0,
    ) -> None:
        raw_url = (supabase_url or os.getenv("SUPABASE_URL", "")).strip().rstrip("/")
        raw_key = (
            service_role_key
            or os.getenv("SUPABASE_SERVICE_ROLE_KEY", "")
            or os.getenv("SUPABASE_SECRET_KEY", "")
        ).strip()
        if not raw_url or not raw_key:
            raise ValueError("SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are required")
        self.base_url = raw_url
        self._api_key = raw_key
        self._timeout = timeout

    def _auth_headers(self) -> dict[str, str]:
        return {
            "apikey": self._api_key,
            "Authorization": f"Bearer {self._api_key}",
        }

    def upload(
        self,
        bucket: str,
        asset_key: str,
        data: bytes,
        mime_type: str,
        *,
        upsert: bool = True,
        cache_control: int = 604800,
    ) -> str:
        bucket = validate_bucket(bucket)
        key = sanitize_asset_key(asset_key)
        clean_mime = validate_mime_type(bucket, mime_type)
        if not data:
            raise ValueError("Upload payload must not be empty")
        if cache_control < 0:
            raise ValueError("cache_control must be >= 0")

        encoded_key = quote(key, safe="/")
        url = f"{self.base_url}/storage/v1/object/{bucket}/{encoded_key}"
        headers = {
            **self._auth_headers(),
            "Content-Type": clean_mime,
            "cache-control": f"max-age={cache_control}",
            "x-upsert": "true" if upsert else "false",
        }
        res = httpx.post(url, headers=headers, content=data, timeout=self._timeout)
        res.raise_for_status()
        return key

    def delete(self, bucket: str, asset_key: str) -> None:
        bucket = validate_bucket(bucket)
        key = sanitize_asset_key(asset_key)
        encoded_key = quote(key, safe="/")
        url = f"{self.base_url}/storage/v1/object/{bucket}/{encoded_key}"
        res = httpx.delete(url, headers=self._auth_headers(), timeout=self._timeout)
        res.raise_for_status()

    def get_public_url(self, bucket: str, asset_key: str) -> str:
        bucket = validate_bucket(bucket)
        key = sanitize_asset_key(asset_key)
        encoded_key = quote(key, safe="/")
        return f"{self.base_url}/storage/v1/object/public/{bucket}/{encoded_key}"

    def create_signed_url(self, bucket: str, asset_key: str, expires_in: int = 3600) -> str:
        bucket = validate_bucket(bucket)
        key = sanitize_asset_key(asset_key)
        if expires_in <= 0:
            raise ValueError("expires_in must be positive")
        encoded_key = quote(key, safe="/")
        url = f"{self.base_url}/storage/v1/object/sign/{bucket}/{encoded_key}"
        res = httpx.post(
            url,
            headers={**self._auth_headers(), "Content-Type": "application/json"},
            json={"expiresIn": expires_in},
            timeout=self._timeout,
        )
        res.raise_for_status()
        signed_path = res.json()["signedURL"]
        if signed_path.startswith("http"):
            return signed_path
        normalized = "/" + signed_path.lstrip("/")
        prefix = "" if normalized.startswith("/storage/v1/") else "/storage/v1"
        return f"{self.base_url}{prefix}{normalized}"

    def read_range(
        self, bucket: str, asset_key: str, range_header: str | None = None
    ) -> tuple[bytes, int, int, int]:
        bucket = validate_bucket(bucket)
        key = sanitize_asset_key(asset_key)
        encoded_key = quote(key, safe="/")
        url = f"{self.base_url}/storage/v1/object/{bucket}/{encoded_key}"
        headers = dict(self._auth_headers())
        if range_header:
            headers["Range"] = range_header
        res = httpx.get(url, headers=headers, timeout=self._timeout)
        res.raise_for_status()
        data = res.content
        content_range = res.headers.get("content-range", "")
        cr_match = re.match(r"^bytes\s+(\d+)-(\d+)/(\d+)$", content_range.strip())
        if cr_match:
            return data, int(cr_match.group(1)), int(cr_match.group(2)), int(cr_match.group(3))
        total = len(data)
        return data, 0, max(0, total - 1), total


class LocalDiskStorageAdapter(StorageAdapter):
    """Local filesystem adapter for offline dev/testing with 4-bucket isolation and HTTP Range support."""

    def __init__(self, root_dir: str | Path | None = None, public_base_url: str = "/storage") -> None:
        raw_root = root_dir or os.getenv("LOCAL_STORAGE_DIR", ".local-storage")
        self.root_dir = Path(raw_root).resolve()
        self.public_base_url = public_base_url.rstrip("/")

    def _resolve_path(self, bucket: str, asset_key: str) -> Path:
        bucket = validate_bucket(bucket)
        key = sanitize_asset_key(asset_key)
        bucket_root = (self.root_dir / bucket).resolve()
        target = (bucket_root / key).resolve()
        if not target.is_relative_to(bucket_root):
            raise ValueError(f"Path traversal rejected: {asset_key!r}")
        return target

    def upload(
        self,
        bucket: str,
        asset_key: str,
        data: bytes,
        mime_type: str,
        *,
        upsert: bool = True,
        cache_control: int = 604800,
    ) -> str:
        validate_mime_type(bucket, mime_type)
        if not data:
            raise ValueError("Upload payload must not be empty")
        if cache_control < 0:
            raise ValueError("cache_control must be >= 0")
        target = self._resolve_path(bucket, asset_key)
        if target.exists() and not upsert:
            raise FileExistsError(f"Object already exists: {bucket}/{asset_key}")
        target.parent.mkdir(parents=True, exist_ok=True)
        target.write_bytes(data)
        return sanitize_asset_key(asset_key)

    def delete(self, bucket: str, asset_key: str) -> None:
        target = self._resolve_path(bucket, asset_key)
        if target.exists():
            target.unlink()

    def get_public_url(self, bucket: str, asset_key: str) -> str:
        bucket = validate_bucket(bucket)
        key = sanitize_asset_key(asset_key)
        return f"{self.public_base_url}/{bucket}/{quote(key, safe='/')}"

    def create_signed_url(self, bucket: str, asset_key: str, expires_in: int = 3600) -> str:
        if expires_in <= 0:
            raise ValueError("expires_in must be positive")
        return f"{self.get_public_url(bucket, asset_key)}?expires_in={expires_in}"

    def read_range(
        self, bucket: str, asset_key: str, range_header: str | None = None
    ) -> tuple[bytes, int, int, int]:
        target = self._resolve_path(bucket, asset_key)
        if not target.is_file():
            raise FileNotFoundError(f"Object not found: {bucket}/{asset_key}")
        total = target.stat().st_size
        if not range_header:
            return target.read_bytes(), 0, max(0, total - 1), total
        start, end = parse_byte_range(range_header, total)
        with target.open("rb") as fh:
            fh.seek(start)
            chunk = fh.read(end - start + 1)
        return chunk, start, end, total
