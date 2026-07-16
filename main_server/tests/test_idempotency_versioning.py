import uuid


def _upload(client, seed_catalog, sample_xlsx_bytes, idem: str):
    org = seed_catalog["organization"]
    template = seed_catalog["template"]
    period = seed_catalog["period"]
    return client.post(
        "/api/v1/submission/upload",
        headers={"Idempotency-Key": idem},
        data={
            "organization_id": str(org.id),
            "template_id": str(template.id),
            "reporting_period_id": str(period.id),
            "submitter_name": "Nguyen Van A",
            "submitter_phone": "0900000000",
        },
        files={"file": ("baocao.xlsx", sample_xlsx_bytes, "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet")},
    )


def test_same_idempotency_key_does_not_create_duplicate(client, seed_catalog, sample_xlsx_bytes, db_session):
    idem = str(uuid.uuid4())
    first = _upload(client, seed_catalog, sample_xlsx_bytes, idem)
    second = _upload(client, seed_catalog, sample_xlsx_bytes, idem)

    assert first.status_code == 201
    assert second.status_code == 201
    assert first.json() == second.json()

    from app.models.submission import SubmissionVersion

    count = db_session.query(SubmissionVersion).filter_by(idempotency_key=idem).count()
    assert count == 1


def test_resubmission_same_business_key_creates_new_version(client, seed_catalog, sample_xlsx_bytes):
    first = _upload(client, seed_catalog, sample_xlsx_bytes, str(uuid.uuid4()))
    second = _upload(client, seed_catalog, sample_xlsx_bytes, str(uuid.uuid4()))

    assert first.status_code == 201
    assert second.status_code == 201
    assert first.json()["submission_id"] == second.json()["submission_id"]
    assert first.json()["receipt_code"] == second.json()["receipt_code"]
    assert first.json()["version_no"] == 1
    assert second.json()["version_no"] == 2
