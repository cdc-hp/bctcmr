import os
import uuid
from datetime import date
from pathlib import Path

os.environ.setdefault("DATABASE_URL", "postgresql+psycopg2://tcmr:tcmr@localhost:5432/tcmr_test")
os.environ.setdefault("JWT_SECRET_KEY", "test-secret-key")
os.environ.setdefault("RELAY_TOKEN", "test-relay-token")
os.environ.setdefault("RATE_LIMIT_UPLOAD", "20/minute")
os.environ.setdefault("CAPTCHA_ENABLED", "false")
os.environ.setdefault("AV_SCAN_ENABLED", "false")

import psycopg2  # noqa: E402
import pytest  # noqa: E402
from fastapi.testclient import TestClient  # noqa: E402
from sqlalchemy import create_engine, text  # noqa: E402
from sqlalchemy.orm import sessionmaker  # noqa: E402


def _ensure_test_database() -> None:
    admin_conn = psycopg2.connect(
        dbname="postgres", user="tcmr", password="tcmr", host="localhost", port=5432
    )
    admin_conn.autocommit = True
    with admin_conn.cursor() as cur:
        cur.execute("SELECT 1 FROM pg_database WHERE datname = 'tcmr_test'")
        if cur.fetchone() is None:
            cur.execute("CREATE DATABASE tcmr_test OWNER tcmr")
    admin_conn.close()


_ensure_test_database()

from app.core.config import get_settings  # noqa: E402
from app.core.rate_limit import limiter  # noqa: E402
from app.core.security import hash_password  # noqa: E402
from app.db.base import Base  # noqa: E402
from app.db.session import get_db  # noqa: E402
from app.main import app  # noqa: E402
from app.models import *  # noqa: E402,F401,F403
from app.models.enums import PeriodType, UserRole  # noqa: E402
from app.models.organization import Organization  # noqa: E402
from app.models.period import ReportingPeriod  # noqa: E402
from app.models.template import ReportTemplate, ReportTemplateVersion  # noqa: E402
from app.models.user import User  # noqa: E402

settings = get_settings()
test_engine = create_engine(settings.DATABASE_URL, future=True)
TestSessionLocal = sessionmaker(bind=test_engine, autoflush=False, autocommit=False, future=True)


@pytest.fixture(scope="session", autouse=True)
def _create_schema(tmp_path_factory):
    Base.metadata.drop_all(test_engine)
    Base.metadata.create_all(test_engine)
    settings.STORAGE_ROOT = tmp_path_factory.mktemp("storage")
    settings.STORAGE_ROOT.mkdir(parents=True, exist_ok=True)
    yield
    Base.metadata.drop_all(test_engine)


@pytest.fixture(autouse=True)
def _reset_rate_limiter():
    limiter.reset()
    yield


@pytest.fixture(autouse=True)
def _clean_tables():
    yield
    with test_engine.begin() as conn:
        for table in reversed(Base.metadata.sorted_tables):
            conn.execute(table.delete())


def _override_get_db():
    db = TestSessionLocal()
    try:
        yield db
    finally:
        db.close()


app.dependency_overrides[get_db] = _override_get_db


@pytest.fixture
def db_session():
    session = TestSessionLocal()
    yield session
    session.close()


@pytest.fixture
def client():
    return TestClient(app)


@pytest.fixture
def seed_catalog(db_session):
    organization = Organization(id=uuid.uuid4(), code="TYT-TEST", name="Trạm Y tế Test")
    template = ReportTemplate(id=uuid.uuid4(), code="TCMR-TEST", name="Biểu mẫu test")
    period = ReportingPeriod(
        id=uuid.uuid4(),
        code="2026-07",
        name="Tháng 7/2026",
        period_type=PeriodType.MONTH,
        year=2026,
        start_date=date(2026, 7, 1),
        end_date=date(2026, 7, 31),
    )
    db_session.add_all([organization, template, period])
    db_session.flush()

    template_version = ReportTemplateVersion(
        id=uuid.uuid4(),
        template_id=template.id,
        version_no=1,
        effective_from=date(2026, 1, 1),
        required_sheet_names=["BaoCao"],
        max_file_size_bytes=5 * 1024 * 1024,
    )
    db_session.add(template_version)
    db_session.commit()

    return {
        "organization": organization,
        "template": template,
        "template_version": template_version,
        "period": period,
    }


@pytest.fixture
def admin_user(db_session):
    user = User(
        id=uuid.uuid4(),
        username="admin_test",
        password_hash=hash_password("Passw0rd!"),
        full_name="Admin Test",
        role=UserRole.SYSTEM_ADMIN,
    )
    db_session.add(user)
    db_session.commit()
    return user


@pytest.fixture
def admin_token(client, admin_user):
    resp = client.post("/api/v1/auth/login", json={"username": "admin_test", "password": "Passw0rd!"})
    assert resp.status_code == 200
    return resp.json()["access_token"]


@pytest.fixture
def sample_xlsx_bytes() -> bytes:
    import io

    import openpyxl

    buffer = io.BytesIO()
    workbook = openpyxl.Workbook()
    sheet = workbook.active
    sheet.title = "BaoCao"
    sheet["A1"] = "So lieu tiem chung mau"
    workbook.save(buffer)
    return buffer.getvalue()
