import uuid


def test_health_ready(client):
    resp = client.get("/api/v1/health/ready")
    assert resp.status_code == 200
    assert resp.json()["status"] == "ready"


def test_submission_config_lists_active_catalog(client, seed_catalog):
    resp = client.get("/api/v1/submission/config")
    assert resp.status_code == 200
    body = resp.json()
    assert any(o["code"] == "TYT-TEST" for o in body["organizations"])
    assert any(t["code"] == "TCMR-TEST" for t in body["templates"])
    assert any(p["code"] == "2026-07" for p in body["reporting_periods"])


def test_direct_upload_succeeds_and_persists_to_db(client, seed_catalog, sample_xlsx_bytes, db_session):
    org = seed_catalog["organization"]
    template = seed_catalog["template"]
    period = seed_catalog["period"]

    resp = client.post(
        "/api/v1/submission/upload",
        headers={"Idempotency-Key": str(uuid.uuid4())},
        data={
            "organization_id": str(org.id),
            "template_id": str(template.id),
            "reporting_period_id": str(period.id),
            "submitter_name": "Nguyen Van A",
            "submitter_phone": "0900000000",
        },
        files={"file": ("baocao.xlsx", sample_xlsx_bytes, "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet")},
    )
    assert resp.status_code == 201, resp.text
    body = resp.json()
    assert body["receipt_code"].startswith("TCMR-")
    assert body["version_no"] == 1
    assert body["status"] == "RECEIVED"

    from app.models.submission import Submission

    submission = db_session.query(Submission).filter_by(id=uuid.UUID(body["submission_id"])).one()
    assert submission.receipt_code == body["receipt_code"]
    assert submission.organization_id == org.id


def test_receipt_lookup_returns_minimal_status_only(client, seed_catalog, sample_xlsx_bytes):
    org = seed_catalog["organization"]
    template = seed_catalog["template"]
    period = seed_catalog["period"]

    upload_resp = client.post(
        "/api/v1/submission/upload",
        headers={"Idempotency-Key": str(uuid.uuid4())},
        data={
            "organization_id": str(org.id),
            "template_id": str(template.id),
            "reporting_period_id": str(period.id),
            "submitter_name": "Nguyen Van A",
            "submitter_phone": "0900000000",
        },
        files={"file": ("baocao.xlsx", sample_xlsx_bytes, "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet")},
    )
    receipt_code = upload_resp.json()["receipt_code"]

    resp = client.get(f"/api/v1/submission/receipt/{receipt_code}")
    assert resp.status_code == 200
    body = resp.json()
    assert set(body.keys()) == {"receipt_code", "status", "submitted_at", "organization_name"}

    missing_resp = client.get("/api/v1/submission/receipt/TCMR-2026-NOTFOUND")
    assert missing_resp.status_code == 404
