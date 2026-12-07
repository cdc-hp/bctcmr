from fastapi import APIRouter, Depends, File, HTTPException, UploadFile
from fastapi.responses import Response
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from ..db import get_db
from ..models import Report, Template, TemplateField, User
from ..schemas import TemplateIn, TemplateOut, TemplatePreview
from ..security import get_current_user, require_roles
from ..services.common import formula_names
from ..services.excel import build_sample_template, parse_template

router = APIRouter(prefix="/templates", tags=["Mẫu báo cáo"])
admin_only = require_roles("admin")
XLSX = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"


@router.get("", response_model=list[TemplateOut])
def list_templates(db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    q = select(Template).order_by(Template.created_at.desc())
    if user.role != "admin":
        q = q.where(Template.active.is_(True))
    return db.scalars(q).all()


@router.get("/sample")
def download_sample(_: User = Depends(get_current_user)):
    return Response(build_sample_template(), media_type=XLSX,
                    headers={"Content-Disposition": 'attachment; filename="mau_bao_cao_TCMR.xlsx"'})


@router.post("/preview", response_model=TemplatePreview)
async def preview_template(file: UploadFile = File(...), _: User = Depends(admin_only)):
    if not (file.filename or "").lower().endswith((".xlsx", ".xlsm")):
        raise HTTPException(400, "Chỉ nhận file Excel .xlsx")
    content = await file.read()
    try:
        return parse_template(content, file.filename or "mau.xlsx")
    except ValueError as exc:
        raise HTTPException(400, str(exc))


@router.get("/{template_id}", response_model=TemplateOut)
def get_template(template_id: int, db: Session = Depends(get_db), _: User = Depends(get_current_user)):
    t = db.get(Template, template_id)
    if not t:
        raise HTTPException(404, "Không tìm thấy mẫu báo cáo")
    return t


def _validate(body: TemplateIn):
    codes = [f.code.strip().upper() for f in body.fields]
    if not codes:
        raise HTTPException(400, "Mẫu cần ít nhất một trường dữ liệu")
    dup = {c for c in codes if codes.count(c) > 1}
    if dup:
        raise HTTPException(400, f"Mã trường bị trùng: {', '.join(sorted(dup))}")
    for f in body.fields:
        if f.data_type == "formula":
            if not f.formula:
                raise HTTPException(400, f"Trường '{f.label}' là công thức nhưng chưa nhập công thức")
            try:
                missing = formula_names(f.formula) - set(codes)
            except (ValueError, SyntaxError):
                raise HTTPException(400, f"Công thức của '{f.label}' không hợp lệ")
            if missing:
                raise HTTPException(400, f"Công thức của '{f.label}' dùng mã chưa có: {', '.join(sorted(missing))}")


def _fields(body: TemplateIn) -> list[TemplateField]:
    out = []
    for i, f in enumerate(body.fields):
        data = f.model_dump()
        data["code"] = data["code"].strip().upper()
        if data["data_type"] in ("text", "formula"):
            data["aggregate"] = "none"
        if data["data_type"] != "formula":
            data["formula"] = None
        out.append(TemplateField(**data, order=i))
    return out


@router.post("", response_model=TemplateOut)
def create_template(body: TemplateIn, db: Session = Depends(get_db), _: User = Depends(admin_only)):
    _validate(body)
    if db.scalar(select(Template).where(Template.code == body.code)):
        raise HTTPException(400, "Mã mẫu đã tồn tại, hãy đổi mã khác")
    t = Template(**body.model_dump(exclude={"fields"}))
    t.fields = _fields(body)
    db.add(t)
    db.commit()
    db.refresh(t)
    return t


@router.put("/{template_id}", response_model=TemplateOut)
def update_template(template_id: int, body: TemplateIn, db: Session = Depends(get_db), _: User = Depends(admin_only)):
    t = db.get(Template, template_id)
    if not t:
        raise HTTPException(404, "Không tìm thấy mẫu báo cáo")
    _validate(body)
    if db.scalar(select(Template).where(Template.code == body.code, Template.id != template_id)):
        raise HTTPException(400, "Mã mẫu đã tồn tại")
    for k, v in body.model_dump(exclude={"fields"}).items():
        setattr(t, k, v)
    t.fields.clear()
    db.flush()
    t.fields = _fields(body)
    db.commit()
    db.refresh(t)
    return t


@router.delete("/{template_id}")
def delete_template(template_id: int, db: Session = Depends(get_db), _: User = Depends(admin_only)):
    t = db.get(Template, template_id)
    if not t:
        raise HTTPException(404, "Không tìm thấy mẫu báo cáo")
    if db.scalar(select(func.count()).select_from(Report).where(Report.template_id == template_id)):
        t.active = False
        db.commit()
        return {"ok": True, "deactivated": True}
    db.delete(t)
    db.commit()
    return {"ok": True, "deactivated": False}
