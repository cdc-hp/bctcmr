from datetime import datetime, timezone
from typing import Any, Optional

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import select
from sqlalchemy.orm import Session

from ..db import get_db
from ..models import Report, Template, Unit, User
from ..schemas import ReportIn, ReportOut, ReviewIn
from ..security import get_current_user, require_roles
from ..services.common import apply_formulas, to_number, valid_period

router = APIRouter(prefix="/reports", tags=["Báo cáo Trạm Y tế"])


def clean_values(template: Template, raw: dict[str, Any]) -> tuple[dict[str, Any], dict[str, str]]:
    values: dict[str, Any] = {}
    errors: dict[str, str] = {}
    for f in template.fields:
        v = raw.get(f.code)
        if f.data_type == "formula":
            continue
        if v is None or (isinstance(v, str) and v.strip() == ""):
            values[f.code] = None
            continue
        if f.data_type == "text":
            values[f.code] = str(v).strip()
            continue
        n = to_number(v)
        if n is None:
            errors[f.code] = "Phải là số"
            continue
        if f.data_type == "int":
            if not float(n).is_integer():
                errors[f.code] = "Phải là số nguyên"
                continue
            if n < 0:
                errors[f.code] = "Không được âm"
                continue
            n = int(n)
        values[f.code] = n
    return apply_formulas(template.fields, values), errors


def check_required(template: Template, values: dict[str, Any]) -> dict[str, str]:
    return {f.code: "Bắt buộc nhập" for f in template.fields
            if f.required and f.data_type != "formula" and values.get(f.code) in (None, "")}


def _can_access(user: User, report: Report):
    if user.role == "tram" and report.unit_id != user.unit_id:
        raise HTTPException(403, "Bạn chỉ xem được báo cáo của Trạm mình")


@router.get("", response_model=list[ReportOut])
def list_reports(template_id: Optional[int] = None, period: Optional[str] = None, status: Optional[str] = None,
                 unit_id: Optional[int] = None, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    q = select(Report).order_by(Report.period.desc(), Report.updated_at.desc())
    if user.role == "tram":
        q = q.where(Report.unit_id == user.unit_id)
    elif unit_id:
        q = q.where(Report.unit_id == unit_id)
    if template_id:
        q = q.where(Report.template_id == template_id)
    if period:
        q = q.where(Report.period == period)
    if status:
        q = q.where(Report.status == status)
    return db.scalars(q).all()


@router.get("/{report_id}", response_model=ReportOut)
def get_report(report_id: int, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    r = db.get(Report, report_id)
    if not r:
        raise HTTPException(404, "Không tìm thấy báo cáo")
    _can_access(user, r)
    return r


class ReportError(Exception):
    def __init__(self, status: int, detail):
        self.status, self.detail = status, detail


def upsert_report(db: Session, template: Template, unit_id: Optional[int], period: str, raw_values: dict[str, Any],
                  note: Optional[str], submit: bool, role: str) -> Report:
    """Tạo/cập nhật báo cáo một Trạm một kỳ. Dùng chung cho API và cho kênh dự phòng Google Drive."""
    if not template.active:
        raise ReportError(404, "Mẫu báo cáo đã ngừng dùng")
    if not valid_period(period, template.frequency):
        raise ReportError(400, "Kỳ báo cáo không đúng định dạng")
    if not unit_id or not db.get(Unit, unit_id):
        raise ReportError(400, "Chưa chọn Trạm Y tế")
    report = db.scalar(select(Report).where(Report.template_id == template.id, Report.unit_id == unit_id,
                                            Report.period == period))
    if report and role == "tram" and report.status in ("submitted", "approved"):
        raise ReportError(400, "Báo cáo đã nộp, không sửa được. Liên hệ CDC để được trả lại nếu cần sửa.")
    values, errors = clean_values(template, raw_values)
    if submit:
        errors.update(check_required(template, values))
    if errors:
        raise ReportError(422, {"message": "Số liệu chưa hợp lệ", "errors": errors})
    if not report:
        report = Report(template_id=template.id, unit_id=unit_id, period=period)
        db.add(report)
    report.values = values
    report.note = note
    if submit:
        report.status = "submitted"
        report.submitted_at = datetime.now(timezone.utc)
    elif role == "tram" or report.status not in ("submitted", "approved"):
        # Trạm lưu nháp; CDC/Admin sửa hộ báo cáo đã nộp thì giữ nguyên trạng thái
        report.status = "draft"
    return report


@router.post("", response_model=ReportOut)
def save_report(body: ReportIn, submit: bool = False, db: Session = Depends(get_db),
                user: User = Depends(get_current_user)):
    """Tạo hoặc cập nhật báo cáo của một Trạm cho một kỳ. submit=true để nộp luôn."""
    template = db.get(Template, body.template_id)
    if not template:
        raise HTTPException(404, "Mẫu báo cáo không tồn tại")
    unit_id = user.unit_id if user.role == "tram" else body.unit_id
    try:
        report = upsert_report(db, template, unit_id, body.period, body.values, body.note, submit, user.role)
    except ReportError as exc:
        raise HTTPException(exc.status, exc.detail)
    db.commit()
    db.refresh(report)
    return report


@router.post("/{report_id}/review", response_model=ReportOut)
def review_report(report_id: int, body: ReviewIn, db: Session = Depends(get_db),
                  _: User = Depends(require_roles("admin", "cdc"))):
    r = db.get(Report, report_id)
    if not r:
        raise HTTPException(404, "Không tìm thấy báo cáo")
    if r.status not in ("submitted", "approved"):
        raise HTTPException(400, "Chỉ duyệt được báo cáo đã nộp")
    if body.action == "return" and not (body.note or "").strip():
        raise HTTPException(400, "Hãy ghi lý do trả lại để Trạm biết cần sửa gì")
    r.status = "approved" if body.action == "approve" else "returned"
    r.review_note = body.note
    r.reviewed_at = datetime.now(timezone.utc)
    db.commit()
    db.refresh(r)
    return r
