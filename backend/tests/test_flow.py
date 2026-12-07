import io

from openpyxl import Workbook

from .conftest import login
from .pdf_helper import make_pdf


def test_roles_and_login(client):
    assert client.post("/api/auth/login", data={"username": "admin", "password": "sai"}).status_code == 400
    tram = login(client, "tram01", "tram123")
    assert client.get("/api/users", headers=tram).status_code == 403
    assert client.get("/api/auth/me", headers=tram).json()["role"] == "tram"


def test_template_upload_preview_and_create(client):
    admin = login(client, "admin", "admin123")
    sample = client.get("/api/templates/sample", headers=admin)
    assert sample.status_code == 200
    r = client.post("/api/templates/preview", headers=admin,
                    files={"file": ("mau.xlsx", sample.content, "application/octet-stream")})
    assert r.status_code == 200, r.text
    p = r.json()
    assert p["code"] == "TCMR_THANG" and p["frequency"] == "month"
    codes = {f["code"]: f for f in p["fields"]}
    assert codes["TL_TCDD"]["data_type"] == "formula"
    assert codes["NHIET_DO_TU"]["aggregate"] == "avg"
    assert codes["GHI_CHU"]["data_type"] == "text"

    # File "dạng biểu mẫu" không có bảng định nghĩa -> lấy dòng tiêu đề
    wb = Workbook()
    wb.active.append(["STT", "Tên đơn vị", "Số trẻ tiêm BCG", "Số trẻ tiêm Sởi"])
    buf = io.BytesIO()
    wb.save(buf)
    r = client.post("/api/templates/preview", headers=admin,
                    files={"file": ("bieu_mau_quy.xlsx", buf.getvalue(), "application/octet-stream")})
    p2 = r.json()
    assert [f["label"] for f in p2["fields"]] == ["Số trẻ tiêm BCG", "Số trẻ tiêm Sởi"]
    assert p2["warnings"]
    p2["frequency"] = "quarter"
    r = client.post("/api/templates", headers=admin, json=p2)
    assert r.status_code == 200, r.text

    bad = dict(p2, code="XX", fields=[{"code": "A", "label": "A", "data_type": "formula", "formula": "B*2"}])
    assert client.post("/api/templates", headers=admin, json=bad).status_code == 400


def _tcmr(client, headers):
    return next(t for t in client.get("/api/templates", headers=headers).json() if t["code"] == "TCMR_THANG")


def test_station_report_flow_and_aggregate(client):
    tram = login(client, "tram07", "tram123")
    cdc = login(client, "cdc", "cdc123")
    t = _tcmr(client, tram)
    period = "2026-12"
    values = {f["code"]: 10 for f in t["fields"] if f["data_type"] in ("int",)}
    values["DT_DUOI1"] = 40
    values["NHIET_DO_TU"] = "4,5"

    r = client.post("/api/reports", headers=tram, json={"template_id": t["id"], "period": period, "values": {"BCG": "abc"}})
    assert r.status_code == 422
    r = client.post("/api/reports?submit=true", headers=tram, json={"template_id": t["id"], "period": period, "values": {"BCG": 5}})
    assert r.status_code == 422 and "DT_DUOI1" in r.json()["detail"]["errors"]

    r = client.post("/api/reports?submit=true", headers=tram, json={"template_id": t["id"], "period": period, "values": values})
    assert r.status_code == 200, r.text
    rep = r.json()
    assert rep["status"] == "submitted"
    assert rep["values"]["TL_TCDD"] == 25.0 and rep["values"]["NHIET_DO_TU"] == 4.5
    # Đã nộp thì Trạm không sửa được
    assert client.post("/api/reports", headers=tram, json={"template_id": t["id"], "period": period, "values": values}).status_code == 400

    # Trạm khác không xem được
    other = login(client, "tram01", "tram123")
    assert client.get(f"/api/reports/{rep['id']}", headers=other).status_code == 403

    # CDC trả lại rồi Trạm sửa, nộp lại
    assert client.post(f"/api/reports/{rep['id']}/review", headers=cdc, json={"action": "return"}).status_code == 400
    r = client.post(f"/api/reports/{rep['id']}/review", headers=cdc, json={"action": "return", "note": "Sai BCG"})
    assert r.json()["status"] == "returned"
    values["BCG"] = 12
    r = client.post("/api/reports?submit=true", headers=tram, json={"template_id": t["id"], "period": period, "values": values})
    assert r.json()["status"] == "submitted"

    tram8 = login(client, "tram08", "tram123")
    v8 = dict(values, DT_DUOI1=60, TCDD=30, BCG=20, NHIET_DO_TU=5.5)
    client.post("/api/reports?submit=true", headers=tram8, json={"template_id": t["id"], "period": period, "values": v8})

    agg = client.get(f"/api/aggregate?template_id={t['id']}&period={period}", headers=cdc).json()
    assert agg["included_units"] == 2 and agg["counts"]["missing"] == 6
    tot = agg["totals"]
    assert tot["BCG"] == 32 and tot["DT_DUOI1"] == 100 and tot["TCDD"] == 40
    assert tot["TL_TCDD"] == 40.0 and tot["NHIET_DO_TU"] == 5.0 and tot["GHI_CHU"] is None

    assert client.get(f"/api/aggregate?template_id={t['id']}&period={period}", headers=tram).status_code == 403
    x = client.get(f"/api/aggregate/export?template_id={t['id']}&period={period}", headers=cdc)
    assert x.status_code == 200 and x.content[:2] == b"PK"


def test_pdf_reconcile(client):
    cdc = login(client, "cdc", "cdc123")
    t = _tcmr(client, cdc)
    period = "2026-12"
    tot = client.get(f"/api/aggregate?template_id={t['id']}&period={period}", headers=cdc).json()["totals"]
    rows = [("Số trẻ dưới 1 tuổi (đối tượng)", str(tot["DT_DUOI1"])),
            ("Tiêm BCG", str(tot["BCG"] + 3)),  # lệch
            ("DPT-VGB-Hib mũi 1", str(tot["DPT_VGB_HIB1"])),
            ("DPT-VGB-Hib mũi 2", str(tot["DPT_VGB_HIB2"])),
            ("DPT-VGB-Hib mũi 3", str(tot["DPT_VGB_HIB3"])),
            ("Tiêm VGB sơ sinh trong 24 giờ", str(tot["VGB_24H"])),
            ("Tỷ lệ tiêm chủng đầy đủ", "40,0%"),
            ("Nhiệt độ tủ bảo quản trung bình", "5,0")]
    for as_table in (True, False):
        pdf = make_pdf("BÁO CÁO TCMR THÁNG 12/2026", rows, as_table)
        r = client.post("/api/reconcile", headers=cdc, data={"template_id": t["id"], "period": period},
                        files={"file": ("bc.pdf", pdf, "application/pdf")})
        assert r.status_code == 200, r.text
        res = {x["code"]: x for x in r.json()["results"]}
        assert res["BCG"]["status"] == "lech" and res["BCG"]["diff"] == 3, res["BCG"]
        for code in ("DT_DUOI1", "DPT_VGB_HIB1", "DPT_VGB_HIB2", "DPT_VGB_HIB3", "VGB_24H", "TL_TCDD", "NHIET_DO_TU"):
            assert res[code]["status"] == "khop", (as_table, res[code])
        assert res["OPV3"]["status"] == "khong_tim_thay"

    # PDF không có chữ
    blank = make_pdf("", [], as_table=False)
    r = client.post("/api/reconcile", headers=cdc, data={"template_id": t["id"], "period": period},
                    files={"file": ("scan.pdf", blank, "application/pdf")})
    assert r.status_code == 400


def test_dashboard(client):
    cdc = login(client, "cdc", "cdc123")
    d = client.get("/api/dashboard", headers=cdc).json()
    assert d["aggregate"]["total_units"] == 8 and len(d["trend"]) >= 3
    tram = login(client, "tram01", "tram123")
    assert "my_reports" in client.get("/api/dashboard", headers=tram).json()
