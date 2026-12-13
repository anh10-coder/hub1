"""Storage adapter with strict bucket, MIME, and path-traversal validation.

Sources:
- Supabase Storage Public & Signed URLs: https://supabase.com/docs/guides/storage/serving/downloads
- Supabase Storage Smart CDN: https://supabase.com/docs/guides/storage/cdn/smart-cdn
"""

from __future__ import annotations

import os
import re
from abc import ABC, abstractmethod
from pathlib import PurePosixPath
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
