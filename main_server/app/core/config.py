from functools import lru_cache
from pathlib import Path

from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", env_file_encoding="utf-8", extra="ignore")

    APP_NAME: str = "TCMR Main Server"
    API_V1_PREFIX: str = "/api/v1"

    DATABASE_URL: str = "postgresql+psycopg2://tcmr:tcmr@localhost:5432/tcmr"

    JWT_SECRET_KEY: str = "change-me-in-production"
    JWT_ALGORITHM: str = "HS256"
    ACCESS_TOKEN_EXPIRE_MINUTES: int = 30
    REFRESH_TOKEN_EXPIRE_MINUTES: int = 60 * 24 * 7

    STORAGE_ROOT: Path = Path(__file__).resolve().parents[2] / "storage"
    MAX_UPLOAD_SIZE_BYTES: int = 10 * 1024 * 1024
    ALLOWED_UPLOAD_EXTENSIONS: tuple[str, ...] = (".xlsx", ".xlsm")

    CAPTCHA_ENABLED: bool = False
    CAPTCHA_SECRET_KEY: str = ""
    AV_SCAN_ENABLED: bool = False

    RATE_LIMIT_UPLOAD: str = "5/minute"

    RELAY_BASE_URL: str = ""
    RELAY_TOKEN: str = "change-me-relay-token"
    RELAY_SYNC_ENABLED: bool = False
    RELAY_SYNC_INTERVAL_SECONDS: int = 30
    RELAY_SYNC_BATCH_SIZE: int = 10

    CORS_ORIGINS: tuple[str, ...] = ("*",)


@lru_cache
def get_settings() -> Settings:
    return Settings()
