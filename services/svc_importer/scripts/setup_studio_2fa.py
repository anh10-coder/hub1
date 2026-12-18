"""One-time local CLI to provision Studio Owner 2FA credentials for .env.

Usage:
  python services/svc_importer/scripts/setup_studio_2fa.py
  python services/svc_importer/scripts/setup_studio_2fa.py --password "YourStrongPassword"
"""

from __future__ import annotations

import argparse
import getpass
import secrets
import sys
from pathlib import Path

ROOT_DIR = Path(__file__).resolve().parents[3]
if str(ROOT_DIR) not in sys.path:
    sys.path.insert(0, str(ROOT_DIR))

import pyotp

from contracts.hub_contracts import hash_master_password


def _print_qr_if_available(uri: str) -> None:
    try:
        import qrcode  # type: ignore[import-not-found]
    except ImportError:
        print("\n[Info] Cài thêm `pip install qrcode` nếu muốn in mã QR ASCII trực tiếp trên terminal.")
        print(f"Hoặc nhập thủ công URI vào Google Authenticator / Authy:\n  {uri}\n")
        return
    qr = qrcode.QRCode(border=1)
    qr.add_data(uri)
    qr.make(fit=True)
    print("\nQuét mã QR dưới đây bằng Google Authenticator hoặc Authy:\n")
    qr.print_ascii(invert=True)
    print()


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Generate HUB v2 Studio 2FA credentials for .env")
    parser.add_argument("--password", help="Master password (if omitted, prompts interactively)")
    parser.add_argument("--issuer", default="HUB v2 Studio", help="TOTP issuer label")
    parser.add_argument("--account", default="studio-owner", help="TOTP account label")
    args = parser.parse_args(argv)

    password = args.password
    if not password:
        password = getpass.getpass("Nhập Mật khẩu chủ cho Studio (>= 10 ký tự): ").strip()
        confirm = getpass.getpass("Xác nhận lại Mật khẩu chủ: ").strip()
        if password != confirm:
            print("Lỗi: Mật khẩu xác nhận không khớp.", file=sys.stderr)
            return 1
    if len(password) < 8:
        print("Lỗi: Mật khẩu chủ cần tối thiểu 8 ký tự.", file=sys.stderr)
        return 1

    totp_secret = pyotp.random_base32()
    jwt_secret = secrets.token_hex(32)
    pw_hash = hash_master_password(password)
    uri = pyotp.TOTP(totp_secret).provisioning_uri(name=args.account, issuer_name=args.issuer)

    _print_qr_if_available(uri)
    print(f"Mã khóa thủ công (Base32): {totp_secret}")
    print(f"TOTP URI: {uri}")
    print("\n--- DÁN 4 DÒNG SAU VÀO FILE .env (VÀ VERCEL ENV VARS) ---")
    print(f"STUDIO_ADMIN_PASSWORD_HASH={pw_hash}")
    print(f"STUDIO_TOTP_SECRET={totp_secret}")
    print(f"STUDIO_JWT_SECRET={jwt_secret}")
    print("STUDIO_COOKIE_SAMESITE=strict")
    print("--------------------------------------------------------")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
