import os

os.environ.setdefault("DATABASE_URL", "postgresql+psycopg://tcmr:tcmr@localhost:5432/tcmr_test")
os.environ["SEED_DEMO"] = "true"
os.environ["UPLOAD_DIR"] = "/tmp/tcmr_test_uploads"

import pytest  # noqa: E402
from fastapi.testclient import TestClient  # noqa: E402

from app.db import Base, engine  # noqa: E402
from app.main import app  # noqa: E402


@pytest.fixture(scope="session")
def client():
    Base.metadata.drop_all(engine)
    with TestClient(app) as c:
        yield c


def login(client, username, password):
    r = client.post("/api/auth/login", data={"username": username, "password": password})
    assert r.status_code == 200, r.text
    return {"Authorization": f"Bearer {r.json()['access_token']}"}
