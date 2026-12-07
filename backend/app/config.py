from pathlib import Path
from typing import Literal

from pydantic import model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", extra="ignore")

    # postgres: PostgreSQL là kho chính (Drive dùng để sao lưu + nhận báo cáo khi máy chủ offline)
    # drive:    tạm thời lưu toàn bộ dữ liệu lên Google Drive (SQLite trên máy chỉ là bộ đệm)
    storage_mode: Literal["postgres", "drive"] = "postgres"
    database_url: str = ""
    secret_key: str = "doi-khoa-bi-mat-nay-khi-trien-khai-that-2026"
    token_minutes: int = 60 * 12
    upload_dir: Path = Path("uploads")
    seed_demo: bool = True
    frontend_dist: Path = Path(__file__).resolve().parent.parent.parent / "frontend" / "dist"
    reconcile_tolerance: float = 0.0
    cors_origins: str = "http://localhost:5173"

    # Kho Google Drive qua Apps Script (xem drive_relay/README.md)
    relay_url: str = ""
    relay_token: str = ""
    relay_public_token: str = ""
    relay_timeout: float = 30.0
    snapshot_debounce_seconds: float = 4.0
    pending_sync_seconds: int = 60
    backup_minutes: int = 60  # chế độ postgres: chép ảnh chụp lên Drive định kỳ (0 = tắt)

    @model_validator(mode="after")
    def _defaults(self):
        if not self.database_url:
            self.database_url = ("sqlite:///./data/tcmr.db" if self.storage_mode == "drive"
                                 else "postgresql+psycopg://tcmr:tcmr@localhost:5432/tcmr")
        return self

    @property
    def relay_enabled(self) -> bool:
        return bool(self.relay_url and self.relay_token)


settings = Settings()
