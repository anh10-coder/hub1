"""Pure stdlib + Pydantic v2 helpers & contracts for Studio Owner 2FA Auth.

Sources:
- RFC 7519 JWT (HS256): https://datatracker.ietf.org/doc/html/rfc7519
- Python hashlib.pbkdf2_hmac: https://docs.python.org/3/library/hashlib.html#hashlib.pbkdf2_hmac
- Python hmac.compare_digest: https://docs.python.org/3/library/hmac.html#hmac.compare_digest
"""

from __future__ import annotations

import base64
import hashlib
import hmac
import json
import os
import secrets
import time
from typing import Any

from pydantic import BaseModel, ConfigDict, Field

STUDIO_COOKIE_NAME: str = "hub_studio_session"
STUDIO_SESSION_TTL: int = 7200  # 2 hours
_PBKDF2_ITERATIONS: int = 260_000
_PBKDF2_SCHEME: str = "pbkdf2_sha256"

# shortcut: in-memory revoked JWT jti set for V1 single-gateway on Vercel;
# move to Redis / progress.revoked_tokens table when running multi-region or split services.
_REVOKED_JTIS: dict[str, int] = {}


class StudioLoginRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    password: str = Field(min_length=1, max_length=256)
    totp_code: str = Field(min_length=6, max_length=8, pattern=r"^\s*\d{6}\s*$")


class StudioSessionResponse(BaseModel):
    model_config = ConfigDict(extra="forbid")

    authenticated: bool
    expires_at: str | None = None


def _b64url_encode(raw: bytes) -> str:
    return base64.urlsafe_b64encode(raw).rstrip(b"=").decode("ascii")


def _b64url_decode(encoded: str) -> bytes:
    padding = "=" * (-len(encoded) % 4)
    return base64.urlsafe_b64decode(encoded + padding)


def hash_master_password(password: str, salt_hex: str | None = None) -> str:
    """Create a PBKDF2-HMAC-SHA256 hash string (`pbkdf2_sha256$iters$salt$dk`)."""
    if not password:
        raise ValueError("Password must not be empty")
    salt = bytes.fromhex(salt_hex) if salt_hex else secrets.token_bytes(16)
    dk = hashlib.pbkdf2_hmac("sha256", password.encode("utf-8"), salt, _PBKDF2_ITERATIONS)
    return f"{_PBKDF2_SCHEME}${_PBKDF2_ITERATIONS}${salt.hex()}${dk.hex()}"


def verify_master_password(password: str, stored_hash: str) -> bool:
    """Verify password against stored PBKDF2 hash using constant-time comparison."""
    if not password or not stored_hash:
        return False
    parts = stored_hash.strip().split("$")
    if len(parts) != 4 or parts[0] != _PBKDF2_SCHEME:
        return False
    try:
        iterations = int(parts[1])
        salt = bytes.fromhex(parts[2])
        expected_dk = bytes.fromhex(parts[3])
    except ValueError:
        return False
    if iterations < 10_000 or not salt or not expected_dk:
        return False
    candidate_dk = hashlib.pbkdf2_hmac("sha256", password.encode("utf-8"), salt, iterations)
    return hmac.compare_digest(candidate_dk, expected_dk)


def get_studio_jwt_secret() -> str:
    """Return signing secret for Studio 2FA JWT from environment."""
    return (os.getenv("STUDIO_JWT_SECRET") or os.getenv("STUDIO_TOTP_SECRET") or "").strip()


def _prune_revoked(now: int) -> None:
    expired = [jti for jti, exp in _REVOKED_JTIS.items() if exp <= now]
    for jti in expired:
        _REVOKED_JTIS.pop(jti, None)


def revoke_studio_jwt(jti: str, exp: int) -> None:
    now = int(time.time())
    _prune_revoked(now)
    if jti and exp > now:
        _REVOKED_JTIS[jti] = exp


def is_jwt_revoked(jti: str) -> bool:
    now = int(time.time())
    _prune_revoked(now)
    return jti in _REVOKED_JTIS


def clear_revoked_jwts() -> None:
    _REVOKED_JTIS.clear()


def create_studio_jwt(secret: str, ttl_seconds: int = STUDIO_SESSION_TTL) -> tuple[str, str, int]:
    """Mint an HS256 Signed JWT returning `(token, jti, exp_epoch)`."""
    if not secret:
        raise ValueError("JWT signing secret must not be empty")
    now = int(time.time())
    exp = now + ttl_seconds
    jti = secrets.token_hex(16)
    header = _b64url_encode(json.dumps({"alg": "HS256", "typ": "JWT"}, separators=(",", ":")).encode("utf-8"))
    payload = _b64url_encode(
        json.dumps(
            {"sub": "studio_owner", "jti": jti, "iat": now, "exp": exp},
            separators=(",", ":"),
        ).encode("utf-8")
    )
    signing_input = f"{header}.{payload}".encode("ascii")
    sig = _b64url_encode(hmac.new(secret.encode("utf-8"), signing_input, hashlib.sha256).digest())
    return f"{header}.{payload}.{sig}", jti, exp


def verify_studio_jwt(token: str | None, secret: str | None = None) -> dict[str, Any] | None:
    """Verify HS256 JWT signature, expiration, subject, and revocation status."""
    raw = (token or "").strip()
    key = (secret if secret is not None else get_studio_jwt_secret()).strip()
    if not raw or not key:
        return None
    parts = raw.split(".")
    if len(parts) != 3:
        return None
    header_b64, payload_b64, sig_b64 = parts
    signing_input = f"{header_b64}.{payload_b64}".encode("ascii")
    expected_sig = _b64url_encode(hmac.new(key.encode("utf-8"), signing_input, hashlib.sha256).digest())
    if not hmac.compare_digest(sig_b64.encode("ascii"), expected_sig.encode("ascii")):
        return None
    try:
        header = json.loads(_b64url_decode(header_b64))
        payload = json.loads(_b64url_decode(payload_b64))
    except Exception:
        return None
    if header.get("alg") != "HS256" or payload.get("sub") != "studio_owner":
        return None
    exp = payload.get("exp")
    jti = payload.get("jti")
    if not isinstance(exp, int) or not isinstance(jti, str):
        return None
    if exp <= int(time.time()) or is_jwt_revoked(jti):
        return None
    return payload
