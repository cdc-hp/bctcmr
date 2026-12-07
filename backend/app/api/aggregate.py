from typing import Literal, Optional

from fastapi import APIRouter, Depends, File, Form, HTTPException, UploadFile
from fastapi.responses import Response
from sqlalchemy import select
from sqlalchemy.orm import Session

from ..config import settings
from ..db import get_db
from ..models import Reconciliation, Report, Template, Unit, User
from ..schemas import ReconciliationOut
from ..security import get_current_user, require_roles
from ..services.aggregation import aggregate
from ..services.common import period_label, valid_period
from ..services.excel import export_aggregate
from ..services.pdf_reconcile import extract_rows, reconcile
from ..services.storage import load_file, save_file

router = APIRouter(tags=["Tổng hợp & đối soát"])
cdc_roles = require_roles("admin", "cdc")
STATUS_LABEL = {"draft": "Nháp", "submitted": "Đã nộp", "approved": "Đã duyệt", "returned": "Trả lại"}


def _template(db: Session, template_id: int) -> Template:
    t = db.get(Template, template_id)
    if not t:
        raise HTTPException(404, "Không tìm thấy mẫu báo cáo")
    return t


def build_aggregate(db: Session, template: Template, period: str, include: str = "submitted"):
    statuses = ("approved",) if include == "approved" else ("submitted", "approved")
    stations = db.scalars(select(Unit).where(Unit.level == "TRAM", Unit.active.is_(True)).order_by(Unit.name)).all()
    reports = {r.unit_id: r for r in db.scalars(
        select(Report).where(Report.template_id == template.id, Report.period == period)).all()}
    included = [reports[u.id] for u in stations if u.id in reports and reports[u.id].status in statuses]
    totals = aggregate(template.fields, [r.values for r in included])
    units = []
    for u in stations:
        r = reports.get(u.id)
        units.append({
            "unit": {"id": u.id, "code": u.code, "name": u.name},
            "report_id": r.id if r else None,
            "status": r.status if r else "missing",
            "included": bool(r and r.status in statuses),
            "submitted_at": r.submitted_at if r else None,
            "values": r.values if r else {},
        })
    counts = {s: sum(1 for x in units if x["status"] == s) for s in ("missing", "draft", "submitted", "approved", "returned")}
    return {
        "template_id": template.id, "period": period, "period_label": period_label(period), "include": include,
        "totals": totals, "units": units, "counts": counts, "total_units": len(stations),
        "included_units": len(included),
        "completion": round(len(included) / len(stations) * 100, 1) if stations else 0,
    }


@router.get("/aggregate")
def get_aggregate(template_id: int, period: str, include: Literal["submitted", "approved"] = "submitted",
                  db: Session = Depends(get_db), _: User = Depends(cdc_roles)):
    return build_aggregate(db, _template(db, template_id), period, include)


@router.get("/aggregate/export")
def export(template_id: int, period: str, include: Literal["submitted", "approved"] = "submitted",
           db: Session = Depends(get_db), _: User = Depends(cdc_roles)):
    t = _template(db, template_id)
    data = build_aggregate(db, t, period, include)
    units = {u.id: u for u in db.scalars(select(Unit)).all()}
    rows = [(units[x["unit"]["id"]], x["values"], STATUS_LABEL[x["status"]]) for x in data["units"] if x["included"]]
    missing = [x["unit"]["name"] for x in data["units"] if not x["included"]]
    cdc = db.scalar(select(Unit).where(Unit.level == "CDC"))
    content = export_aggregate(t, period, data["totals"], rows, cdc.name if cdc else "CDC", missing)
    name = f"tong_hop_{t.code}_{period}.xlsx"
    return Response(content, media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
                    headers={"Content-Disposition": f'attachment; filename="{name}"'})


@router.post("/reconcile", response_model=ReconciliationOut)
async def create_reconciliation(file: UploadFile = File(...), template_id: int = Form(...), period: str = Form(...),
                                unit_id: Optional[int] = Form(None), tolerance: float = Form(0),
                                db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    """Đối soát PDF với số tổng hợp CDC (bỏ trống unit_id) hoặc với báo cáo của một Trạm."""
    t = _template(db, template_id)
    if not valid_period(period, t.frequency):
        raise HTTPException(400, "Kỳ báo cáo không đúng định dạng")
    if user.role == "tram":
        unit_id = user.unit_id
    if not (file.filename or "").lower().endswith(".pdf"):
        raise HTTPException(400, "Chỉ nhận file PDF")
    content = await file.read()
    if len(content) > 20 * 1024 * 1024:
        raise HTTPException(400, "File quá lớn (tối đa 20MB)")

    if unit_id:
        r = db.scalar(select(Report).where(Report.template_id == t.id, Report.unit_id == unit_id, Report.period == period))
        if not r:
            raise HTTPException(400, "Trạm chưa có báo cáo kỳ này trên hệ thống để đối soát")
        expected = r.values
    else:
        expected = build_aggregate(db, t, period)["totals"]

    try:
        rows, _pages = extract_rows(content)
    except ValueError as exc:
        raise HTTPException(400, str(exc))
    results, summary = reconcile(t.fields, expected, rows, tolerance or settings.reconcile_tolerance)

    rec = Reconciliation(template_id=t.id, period=period, unit_id=unit_id, filename=file.filename or "file.pdf",
                         summary=summary, results=results, created_by=user.id)
    db.add(rec)
    db.commit()
    save_file(f"reconcile_{rec.id}.pdf", content, "application/pdf")
    db.refresh(rec)
    return rec


@router.get("/reconcile", response_model=list[ReconciliationOut])
def list_reconciliations(db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    q = select(Reconciliation).order_by(Reconciliation.created_at.desc()).limit(100)
    if user.role == "tram":
        q = q.where(Reconciliation.unit_id == user.unit_id)
    return db.scalars(q).all()


@router.get("/reconcile/{rec_id}", response_model=ReconciliationOut)
def get_reconciliation(rec_id: int, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    rec = db.get(Reconciliation, rec_id)
    if not rec or (user.role == "tram" and rec.unit_id != user.unit_id):
        raise HTTPException(404, "Không tìm thấy")
    return rec


@router.get("/reconcile/{rec_id}/file")
def get_reconciliation_file(rec_id: int, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    rec = db.get(Reconciliation, rec_id)
    content = load_file(f"reconcile_{rec_id}.pdf") if rec else None
    if not rec or (user.role == "tram" and rec.unit_id != user.unit_id) or not content:
        raise HTTPException(404, "Không tìm thấy")
    return Response(content, media_type="application/pdf")


@router.get("/dashboard")
def dashboard(template_id: Optional[int] = None, period: Optional[str] = None, db: Session = Depends(get_db),
              user: User = Depends(get_current_user)):
    templates = db.scalars(select(Template).where(Template.active.is_(True)).order_by(Template.created_at)).all()
    if not templates:
        return {"template": None}
    t = next((x for x in templates if x.id == template_id), templates[0])
    periods = sorted({p for p in db.scalars(select(Report.period).where(Report.template_id == t.id))}, reverse=True)
    period = period or (periods[0] if periods else None)
    out = {"template": {"id": t.id, "name": t.name, "frequency": t.frequency}, "periods": periods, "period": period}
    if not period:
        return out
    if user.role == "tram":
        mine = db.scalars(select(Report).where(Report.template_id == t.id, Report.unit_id == user.unit_id)
                          .order_by(Report.period.desc())).all()
        out["my_reports"] = [{"id": r.id, "period": r.period, "status": r.status, "values": r.values} for r in mine]
        return out
    data = build_aggregate(db, t, period)
    trend = []
    for p in sorted(periods[:6]):
        d = build_aggregate(db, t, p)
        trend.append({"period": p, "label": period_label(p), "completion": d["completion"], "totals": d["totals"]})
    recent = db.scalars(select(Report).where(Report.status.in_(("submitted", "approved")))
                        .order_by(Report.submitted_at.desc().nullslast()).limit(6)).all()
    out.update(aggregate=data, trend=trend, recent=[
        {"id": r.id, "unit": r.unit.name, "period": r.period, "status": r.status, "submitted_at": r.submitted_at}
        for r in recent])
    return out
