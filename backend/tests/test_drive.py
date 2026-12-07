import os
import socket
import subprocess
import sys
import time
from pathlib import Path

import httpx
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.db import Base, SessionLocal, make_engine
from app.models import Report, Template
from app.services import storage
from app.services.relay import set_relay

from .conftest import login
from .fake_relay import FakeDrive, InProcessRelay, serve

BACKEND = Path(__file__).resolve().parent.parent


def test_snapshot_roundtrip_postgres_to_sqlite(client, tmp_path):
    with SessionLocal() as db:
        snap = storage.export_snapshot(db)
        n_reports = db.scalar(select(func.count()).select_from(Report))
    eng = make_engine(f"sqlite:///{tmp_path}/copy.db")
    Base.metadata.create_all(eng)
    with Session(eng) as db2:
        storage.import_snapshot(db2, snap)
        assert db2.scalar(select(func.count()).select_from(Report)) == n_reports
        t = db2.scalar(select(Template).where(Template.code == "TCMR_THANG"))
        assert any(f.data_type == "formula" for f in t.fields)
        again = storage.export_snapshot(db2)
    assert again["tables"]["reports"] == snap["tables"]["reports"]


def test_pending_reports_imported_from_drive(client):
    drive = FakeDrive()
    set_relay(InProcessRelay(drive).client)
    try:
        tram = login(client, "tram02", "tram123")
        token = tram["Authorization"].split()[1]
        t = next(x for x in client.get("/api/templates", headers=tram).json() if x["code"] == "TCMR_THANG")
        vals = {f["code"]: 5 for f in t["fields"] if f["data_type"] == "int"}
        base = {"template_id": t["id"], "template_code": t["code"], "values": vals, "submit": True,
                "client_time": "2027-01-05T08:00:00+07:00"}
        drive.handle({"token": "pub", "action": "pending_put", "payload": {**base, "auth": token, "period": "2027-01", "unit_id": 1}})
        drive.handle({"token": "pub", "action": "pending_put", "payload": {**base, "auth": token + "x", "period": "2027-02"}})
        # kỳ đã được CDC duyệt -> không ghi đè
        approved = client.get("/api/reports?status=approved", headers=tram).json()[0]["period"]
        drive.handle({"token": "pub", "action": "pending_put", "payload": {**base, "auth": token, "period": approved}})
        assert drive.handle({"token": "pub", "action": "snapshot_get"})["ok"] is False

        assert storage.sync_pending() == 3
        results = sorted(v["result"] for v in drive.processed.values())
        assert results == ["conflict", "imported", "rejected"]
        assert not drive.pending
        r = client.get("/api/reports?period=2027-01", headers=tram).json()
        assert len(r) == 1 and r[0]["status"] == "submitted" and r[0]["unit"]["code"] == "TYT02"
        assert "kênh dự phòng Google Drive" in r[0]["note"]
    finally:
        set_relay(None)


def _free_port():
    s = socket.socket()
    s.bind(("127.0.0.1", 0))
    p = s.getsockname()[1]
    s.close()
    return p


def _start_app(port, env):
    proc = subprocess.Popen([sys.executable, "-m", "uvicorn", "app.main:app", "--port", str(port)], cwd=BACKEND, env=env,
                            stdout=subprocess.PIPE, stderr=subprocess.STDOUT)
    for _ in range(60):
        try:
            if httpx.get(f"http://127.0.0.1:{port}/api/health").status_code == 200:
                return proc
        except httpx.HTTPError:
            time.sleep(0.25)
    proc.kill()
    raise AssertionError(proc.stdout.read().decode())


def test_drive_mode_persists_across_restarts(tmp_path):
    drive = FakeDrive()
    srv = serve(drive)
    env = {**os.environ, "STORAGE_MODE": "drive", "DATABASE_URL": f"sqlite:///{tmp_path}/a.db",
           "RELAY_URL": f"http://127.0.0.1:{srv.server_port}", "RELAY_TOKEN": "srv", "RELAY_PUBLIC_TOKEN": "pub",
           "SNAPSHOT_DEBOUNCE_SECONDS": "0.5", "UPLOAD_DIR": str(tmp_path / "up1"), "SEED_DEMO": "true"}
    port = _free_port()
    proc = _start_app(port, env)
    try:
        base = f"http://127.0.0.1:{port}"
        assert httpx.get(f"{base}/api/config").json()["offline_relay_token"] == "pub"
        tok = httpx.post(f"{base}/api/auth/login", data={"username": "tram03", "password": "tram123"}).json()["access_token"]
        h = {"Authorization": f"Bearer {tok}"}
        t = httpx.get(f"{base}/api/templates", headers=h).json()[0]
        r = httpx.post(f"{base}/api/reports", headers=h, json={"template_id": t["id"], "period": "2027-03", "values": {"BCG": 77}})
        assert r.status_code == 200, r.text
        for _ in range(40):
            snap = drive.snapshot
            if snap and any(x["period"] == "2027-03" for x in snap["tables"]["reports"]):
                break
            time.sleep(0.25)
        else:
            raise AssertionError("Ảnh chụp chưa lên Drive")
    finally:
        proc.terminate()
        proc.wait(10)

    # Máy mới, ổ đĩa trống: dữ liệu phải được tải lại từ Drive
    env2 = {**env, "DATABASE_URL": f"sqlite:///{tmp_path}/b.db", "UPLOAD_DIR": str(tmp_path / "up2")}
    port2 = _free_port()
    proc2 = _start_app(port2, env2)
    try:
        base = f"http://127.0.0.1:{port2}"
        tok = httpx.post(f"{base}/api/auth/login", data={"username": "tram03", "password": "tram123"}).json()["access_token"]
        h = {"Authorization": f"Bearer {tok}"}
        rep = httpx.get(f"{base}/api/reports?period=2027-03", headers=h).json()
        assert len(rep) == 1 and rep[0]["values"]["BCG"] == 77
        st = httpx.get(f"{base}/api/system/status", headers=h).json()
        assert st["storage_mode"] == "drive" and st["loaded_from_drive"]
    finally:
        proc2.terminate()
        proc2.wait(10)
        srv.shutdown()
