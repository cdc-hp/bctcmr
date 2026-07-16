import uuid


def _upload(client, seed_catalog, sample_xlsx_bytes):
    org = seed_catalog["organization"]
    template = seed_catalog["template"]
    period = seed_catalog["period"]
    return client.post(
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


def test_admin_endpoints_reject_unauthenticated(client):
    resp = client.get("/api/v1/admin/submissions")
    assert resp.status_code == 401


def test_admin_login_success_and_wrong_password(client, admin_user):
    ok = client.post("/api/v1/auth/login", json={"username": "admin_test", "password": "Passw0rd!"})
    assert ok.status_code == 200
    assert "access_token" in ok.json()

    bad = client.post("/api/v1/auth/login", json={"username": "admin_test", "password": "wrong"})
    assert bad.status_code == 401


def test_admin_can_list_filter_and_download(client, seed_catalog, sample_xlsx_bytes, admin_token):
    upload_resp = _upload(client, seed_catalog, sample_xlsx_bytes)
    submission_id = upload_resp.json()["submission_id"]

    headers = {"Authorization": f"Bearer {admin_token}"}

    list_resp = client.get(
        "/api/v1/admin/submissions",
        params={"organization_id": str(seed_catalog["organization"].id)},
        headers=headers,
    )
    assert list_resp.status_code == 200
    assert any(item["id"] == submission_id for item in list_resp.json())

    detail_resp = client.get(f"/api/v1/admin/submissions/{submission_id}", headers=headers)
    assert detail_resp.status_code == 200
    assert len(detail_resp.json()["versions"]) == 1

    download_resp = client.get(f"/api/v1/admin/submissions/{submission_id}/download", headers=headers)
    assert download_resp.status_code == 200
    assert download_resp.content == sample_xlsx_bytes


def test_missing_organizations_reports_orgs_without_submission(client, seed_catalog, admin_token):
    headers = {"Authorization": f"Bearer {admin_token}"}
    params = {
        "template_id": str(seed_catalog["template"].id),
        "reporting_period_id": str(seed_catalog["period"].id),
    }
    resp = client.get("/api/v1/admin/missing-organizations", params=params, headers=headers)
    assert resp.status_code == 200
    assert any(o["code"] == "TYT-TEST" for o in resp.json())

    progress_resp = client.get("/api/v1/admin/reporting-progress", params=params, headers=headers)
    assert progress_resp.status_code == 200
    assert progress_resp.json()["missing_count"] == 1
