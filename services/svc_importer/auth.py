"""Studio Owner 2FA Auth router (PBKDF2 master password + PyOTP RFC 6238 TOTP + Signed HttpOnly JWT).

Sources:
- PyOTP TOTP valid_window (RFC 6238): https://pyauth.github.io/pyotp/
- FastAPI Cookies: https://fastapi.tiangolo.com/advanced/response-cookies/
"""

from __future__ import annotations

import os
import time
from collections import defaultdict, deque
from datetime import datetime, timezone

import pyotp
from fastapi import APIRouter, HTTPException, Request, Response, status

from contracts.hub_contracts import (
    STUDIO_COOKIE_NAME,
    STUDIO_SESSION_TTL,
    StudioLoginRequest,
    StudioSessionResponse,
    create_studio_jwt,
    get_studio_jwt_secret,
    revoke_studio_jwt,
    verify_master_password,
    verify_studio_jwt,
)

auth_router = APIRouter(prefix="/api/studio/auth", tags=["studio-auth"])

# shortcut: in-memory brute-force IP lockout & TOTP replay guard for V1 Vercel serverless;
# move to Redis / progress.rate_limits when running multi-region replicas.
_MAX_LOGIN_FAILS = 5
_LOCKOUT_WINDOW_SECONDS = 15 * 60
_LOGIN_FAILS: dict[str, deque[float]] = defaultdict(deque)
_USED_TOTP_STEPS: dict[int, float] = {}


def reset_studio_auth_state() -> None:
    """Clear in-memory lockout & replay trackers (used in unit tests)."""
    _LOGIN_FAILS.clear()
    _USED_TOTP_STEPS.clear()


def _client_ip(request: Request) -> str:
    forwarded = request.headers.get("x-forwarded-for")
    if forwarded:
        return forwarded.split(",")[0].strip()
    return request.client.host if request.client else "local"


def _prune_fails(ip: str, now: float) -> deque[float]:
    bucket = _LOGIN_FAILS[ip]
    while bucket and now - bucket[0] > _LOCKOUT_WINDOW_SECONDS:
        bucket.popleft()
    return bucket


def _cookie_samesite(request: Request | None = None) -> str:
    explicit = os.getenv("STUDIO_COOKIE_SAMESITE", "").strip().lower()
    if explicit in ("strict", "lax", "none"):
        return explicit
    # Cross-origin HTTPS (GitHub Pages -> Vercel API) requires SameSite=None; Secure
    # so HttpOnly 2FA session cookies are sent on subsequent Studio requests.
    if request is not None:
        origin = (request.headers.get("origin") or "").strip().lower()
        host = (request.headers.get("host") or request.url.hostname or "").split(":")[0].lower()
        if origin.startswith("https://") and host and not origin.startswith(f"https://{host}"):
            return "none"
    return "strict"


def _verify_totp_no_replay(secret: str, code: str) -> bool:
    totp = pyotp.TOTP(secret)
    clean_code = code.strip()
    now = int(time.time())
    # Prune old replay markers older than 3 minutes
    for step in [s for s, ts in _USED_TOTP_STEPS.items() if now - ts > 180]:
        _USED_TOTP_STEPS.pop(step, None)

    for delta in (0, -1, 1):
        check_ts = now + delta * totp.interval
        step_index = int(check_ts // totp.interval)
        if totp.verify(clean_code, for_time=check_ts, valid_window=0):
            if step_index in _USED_TOTP_STEPS:
                return False
            _USED_TOTP_STEPS[step_index] = float(now)
            return True
    return False


@auth_router.post("/login", response_model=StudioSessionResponse)
def studio_login(req: StudioLoginRequest, request: Request, response: Response) -> StudioSessionResponse:
    ip = _client_ip(request)
    now = time.monotonic()
    fails = _prune_fails(ip, now)
    if len(fails) >= _MAX_LOGIN_FAILS:
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail="Quá 5 lần sai trong 15 phút. Tài khoản Studio tạm khóa, vui lòng thử lại sau.",
        )

    pw_hash = os.getenv("STUDIO_ADMIN_PASSWORD_HASH", "").strip()
    totp_secret = os.getenv("STUDIO_TOTP_SECRET", "").strip()
    jwt_secret = get_studio_jwt_secret()
    if not pw_hash or not totp_secret or not jwt_secret:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Studio 2FA chưa được cấu hình (STUDIO_ADMIN_PASSWORD_HASH / STUDIO_TOTP_SECRET).",
        )

    pw_ok = verify_master_password(req.password, pw_hash)
    totp_ok = _verify_totp_no_replay(totp_secret, req.totp_code) if pw_ok else False
    if not (pw_ok and totp_ok):
        fails.append(now)
        remaining = max(0, _MAX_LOGIN_FAILS - len(fails))
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail=f"Sai mật khẩu chủ hoặc mã TOTP 6 số (còn {remaining} lần thử).",
        )

    fails.clear()
    token, _jti, exp = create_studio_jwt(jwt_secret, ttl_seconds=STUDIO_SESSION_TTL)
    response.set_cookie(
        key=STUDIO_COOKIE_NAME,
        value=token,
        max_age=STUDIO_SESSION_TTL,
        httponly=True,
        secure=True,
        samesite=_cookie_samesite(request),  # type: ignore[arg-type]
        path="/",
    )
    expires_iso = datetime.fromtimestamp(exp, tz=timezone.utc).isoformat()
    return StudioSessionResponse(authenticated=True, expires_at=expires_iso)


@auth_router.post("/logout", response_model=StudioSessionResponse)
def studio_logout(request: Request, response: Response) -> StudioSessionResponse:
    token = request.cookies.get(STUDIO_COOKIE_NAME)
    payload = verify_studio_jwt(token)
    if payload:
        revoke_studio_jwt(str(payload["jti"]), int(payload["exp"]))
    response.delete_cookie(
        key=STUDIO_COOKIE_NAME,
        path="/",
        httponly=True,
        secure=True,
        samesite=_cookie_samesite(request),  # type: ignore[arg-type]
    )
    return StudioSessionResponse(authenticated=False, expires_at=None)


@auth_router.get("/session", response_model=StudioSessionResponse)
def studio_session(request: Request) -> StudioSessionResponse:
    payload = verify_studio_jwt(request.cookies.get(STUDIO_COOKIE_NAME))
    if not payload:
        return StudioSessionResponse(authenticated=False, expires_at=None)
    expires_iso = datetime.fromtimestamp(int(payload["exp"]), tz=timezone.utc).isoformat()
    return StudioSessionResponse(authenticated=True, expires_at=expires_iso)
