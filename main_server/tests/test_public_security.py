import uuid


def _upload(client, seed_catalog, file_bytes: bytes, filename: str = "baocao.xlsx", idem: str | None = None):
    org = seed_catalog["organization"]
    template = seed_catalog["template"]
    period = seed_catalog["period"]
    return client.post(
        "/api/v1/submission/upload",
        headers={"Idempotency-Key": idem or str(uuid.uuid4())},
        data={
            "organization_id": str(org.id),
            "template_id": str(template.id),
            "reporting_period_id": str(period.id),
            "submitter_name": "Nguyen Van A",
            "submitter_phone": "0900000000",
        },
        files={"file": (filename, file_bytes, "application/octet-stream")},
    )


def test_rejects_wrong_extension(client, seed_catalog):
    resp = _upload(client, seed_catalog, b"not an excel file", filename="report.txt")
    assert resp.status_code == 422
    assert "đuôi" in resp.json()["detail"]


def test_rejects_file_without_zip_signature(client, seed_catalog):
    resp = _upload(client, seed_catalog, b"this is not really a zip/xlsx content", filename="report.xlsx")
    assert resp.status_code == 422


def test_rejects_oversized_file(client, seed_catalog):
    huge_payload = b"PK\x03\x04" + b"0" * (6 * 1024 * 1024)  # vượt max_file_size_bytes=5MB đã seed
    resp = _upload(client, seed_catalog, huge_payload, filename="report.xlsx")
    assert resp.status_code == 422
    assert "dung lượng" in resp.json()["detail"]


def test_rate_limit_blocks_excessive_requests(client, seed_catalog, sample_xlsx_bytes):
    statuses = []
    for _ in range(25):
        resp = _upload(client, seed_catalog, sample_xlsx_bytes)
        statuses.append(resp.status_code)

    assert 429 in statuses, f"Kỳ vọng có request bị chặn 429, nhận được: {statuses}"
