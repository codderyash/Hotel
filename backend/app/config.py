"""Application configuration loaded from environment variables."""

from functools import lru_cache
from pathlib import Path
from typing import List

from pydantic_settings import BaseSettings, SettingsConfigDict


BASE_DIR = Path(__file__).resolve().parent.parent.parent  # ScanServe/
BACKEND_DIR = Path(__file__).resolve().parent.parent  # ScanServe/backend/
FRONTEND_DIST_DIR = BASE_DIR / "frontend" / "dist"
UPLOADS_DIR = BASE_DIR / "uploads"
MENU_UPLOADS_DIR = UPLOADS_DIR / "menu"
LOGO_UPLOADS_DIR = UPLOADS_DIR / "logos"
QR_CODES_DIR = BASE_DIR / "qr_codes"
BACKUPS_DIR = BASE_DIR / "backups"
WIFI_CONFIG_PATH = BASE_DIR / "wifi_config.json"

APP_VERSION = "2.3.1"


class Settings(BaseSettings):
    """Strongly-typed application settings."""

    model_config = SettingsConfigDict(
        env_file=str(BACKEND_DIR / ".env"),
        env_file_encoding="utf-8",
        extra="ignore",
    )

    APP_NAME: str = "ScanServe"
    APP_ENV: str = "production"
    HOST: str = "0.0.0.0"
    PORT: int = 8000
    SERVER_LAN_IP: str = ""
    PUBLIC_BASE_URL: str = ""

    DATABASE_URL: str = (
        "mysql+pymysql://root:password@127.0.0.1:3306/scanserve?charset=utf8mb4"
    )

    JWT_SECRET_KEY: str = (
        "change-this-to-a-long-random-secret-key-for-scanserve-local-server"
    )
    JWT_ALGORITHM: str = "HS256"
    ACCESS_TOKEN_EXPIRE_MINUTES: int = 5256000

    CORS_ORIGINS: str = "*"
    ALLOW_LEGACY_TABLE_URL: bool = True

    AUTO_CREATE_TABLES: bool = True
    AUTO_SEED_DEMO_DATA: bool = True

    DEFAULT_ADMIN_EMAIL: str = "admin@scanserve.local"
    DEFAULT_ADMIN_PASSWORD: str = "Admin@123"
    DEFAULT_KITCHEN_EMAIL: str = "kitchen@scanserve.local"
    DEFAULT_KITCHEN_PASSWORD: str = "Kitchen@123"
    DEFAULT_SUPER_ADMIN_EMAIL: str = "superadmin@scanserve.local"
    DEFAULT_SUPER_ADMIN_PASSWORD: str = "SuperAdmin@123"

    @property
    def cors_origin_list(self) -> List[str]:
        raw = self.CORS_ORIGINS.strip()
        if raw == "*":
            return ["*"]
        return [origin.strip() for origin in raw.split(",") if origin.strip()]

    @property
    def is_sqlite(self) -> bool:
        return self.DATABASE_URL.startswith("sqlite")


@lru_cache()
def get_settings() -> Settings:
    return Settings()


def ensure_runtime_directories() -> None:
    """Create required local asset/data directories if missing."""
    for folder in (
        UPLOADS_DIR,
        MENU_UPLOADS_DIR,
        LOGO_UPLOADS_DIR,
        QR_CODES_DIR,
        BACKUPS_DIR,
    ):
        folder.mkdir(parents=True, exist_ok=True)
