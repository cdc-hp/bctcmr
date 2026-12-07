"""Dữ liệu ban đầu: tài khoản admin luôn có; dữ liệu minh hoạ khi SEED_DEMO=true."""

import random
from datetime import date, datetime, timedelta, timezone

from sqlalchemy import select
from sqlalchemy.orm import Session

from .models import Report, Template, TemplateField, Unit, User
from .security import hash_password
from .services.common import apply_formulas
from .services.excel import build_sample_template, parse_template

STATIONS = ["Trạm Y tế Phường Hồng Bàng", "Trạm Y tế Phường Lê Chân", "Trạm Y tế Phường Ngô Quyền",
            "Trạm Y tế Xã An Hưng", "Trạm Y tế Xã Tân Tiến", "Trạm Y tế Xã Đại Thắng",
            "Trạm Y tế Xã Quang Trung", "Trạm Y tế Xã Bình Minh"]


def _months_back(n: int) -> list[str]:
    d = date.today().replace(day=1)
    out = []
    for _ in range(n):
        d = (d - timedelta(days=1)).replace(day=1)
        out.append(d.strftime("%Y-%m"))
    return list(reversed(out))


def _fake_values(rng: random.Random, fields) -> dict:
    base = rng.randint(40, 120)
    v = {
        "DT_DUOI1": base, "TRE_DE": base + rng.randint(-5, 5), "VGB_24H": int(base * rng.uniform(0.85, 0.98)),
        "BCG": int(base * rng.uniform(0.92, 1.0)), "DPT_VGB_HIB1": int(base * rng.uniform(0.93, 1.0)),
        "DPT_VGB_HIB2": int(base * rng.uniform(0.9, 0.98)), "DPT_VGB_HIB3": int(base * rng.uniform(0.88, 0.97)),
        "OPV3": int(base * rng.uniform(0.88, 0.97)), "IPV1": int(base * rng.uniform(0.85, 0.96)),
        "SOI1": int(base * rng.uniform(0.86, 0.97)), "TCDD": int(base * rng.uniform(0.84, 0.96)),
        "DT_18T": base - rng.randint(0, 6), "SOI_RUBELLA": int(base * rng.uniform(0.8, 0.95)),
        "DPT4": int(base * rng.uniform(0.78, 0.93)), "PNCT": base + rng.randint(0, 10),
        "UV2": int(base * rng.uniform(0.85, 0.98)), "PU_THUONG": rng.randint(0, 6), "TB_NANG": 0,
        "BUOI_TIEM": rng.randint(2, 4), "NHIET_DO_TU": round(rng.uniform(3.5, 6.5), 1), "GHI_CHU": None,
    }
    return apply_formulas(fields, {f.code: v.get(f.code) for f in fields})


def seed(db: Session, demo: bool) -> None:
    if db.scalar(select(User).limit(1)):
        return
    cdc = Unit(code="CDC", name="Trung tâm Kiểm soát bệnh tật (CDC)", level="CDC")
    db.add(cdc)
    db.flush()
    db.add(User(username="admin", full_name="Quản trị hệ thống", role="admin", unit_id=cdc.id,
                password_hash=hash_password("admin123")))
    if not demo:
        db.commit()
        return

    db.add(User(username="cdc", full_name="Khoa Tiêm chủng - CDC", role="cdc", unit_id=cdc.id,
                password_hash=hash_password("cdc123")))
    stations = []
    for i, name in enumerate(STATIONS, start=1):
        u = Unit(code=f"TYT{i:02d}", name=name, level="TRAM", parent_id=cdc.id)
        db.add(u)
        db.flush()
        stations.append(u)
        db.add(User(username=f"tram{i:02d}", full_name=f"Cán bộ TCMR - {name.replace('Trạm Y tế ', '')}",
                    role="tram", unit_id=u.id, password_hash=hash_password("tram123")))

    parsed = parse_template(build_sample_template(), "mau_bao_cao_TCMR.xlsx")
    t = Template(code=parsed["code"], name=parsed["name"], description=parsed["description"],
                 frequency=parsed["frequency"], source_filename=parsed["source_filename"])
    t.fields = [TemplateField(**f, order=i) for i, f in enumerate(parsed["fields"])]
    db.add(t)
    db.flush()

    rng = random.Random(2026)
    months = _months_back(3)
    for mi, period in enumerate(months):
        last = mi == len(months) - 1
        for si, u in enumerate(stations):
            if last and si >= 6:
                continue  # 2 trạm chưa nộp kỳ gần nhất
            status = "approved" if not last else ("draft" if si == 5 else ("submitted" if si >= 3 else "approved"))
            ts = datetime.now(timezone.utc) - timedelta(days=(len(months) - mi) * 28 - si)
            db.add(Report(template_id=t.id, unit_id=u.id, period=period, status=status,
                          values=_fake_values(rng, t.fields),
                          submitted_at=None if status == "draft" else ts,
                          reviewed_at=ts if status == "approved" else None))
    db.commit()
