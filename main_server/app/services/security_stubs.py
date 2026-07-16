"""Điểm mở rộng bảo mật nâng cao — xem docs/09-security-public-upload.md mục 9.2.

Trong MVP các hàm này là stub an toàn (không chặn luồng nộp báo cáo khi tắt
cấu hình), nhưng có chữ ký và vị trí gọi rõ ràng để tích hợp dịch vụ thật sau
này mà không cần đổi luồng nghiệp vụ xung quanh.
"""

from dataclasses import dataclass

from app.core.config import get_settings

settings = get_settings()


def verify_captcha(token: str | None) -> bool:
    """Điểm tích hợp Cloudflare Turnstile / reCAPTCHA thật.

    Khi CAPTCHA_ENABLED=False (mặc định MVP) luôn trả True. Khi bật, cần gọi
    endpoint verify của nhà cung cấp (vd Turnstile: POST
    https://challenges.cloudflare.com/turnstile/v0/siteverify với `token` và
    `CAPTCHA_SECRET_KEY`) và trả về đúng kết quả `success` của họ.
    """
    if not settings.CAPTCHA_ENABLED:
        return True
    return bool(token)


@dataclass
class ScanResult:
    clean: bool
    detail: str = ""


def scan_file(path: str) -> ScanResult:
    """Điểm tích hợp quét virus thật (vd ClamAV qua clamd/pyclamd).

    Khi AV_SCAN_ENABLED=False (mặc định MVP) luôn trả về "clean".
    """
    if not settings.AV_SCAN_ENABLED:
        return ScanResult(clean=True)
    return ScanResult(clean=True)
