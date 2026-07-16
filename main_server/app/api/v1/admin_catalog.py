import uuid
from datetime import date

from fastapi import APIRouter, Depends, status
from pydantic import BaseModel
from sqlalchemy.orm import Session

from app.api.deps import require_roles
from app.db.session import get_db
from app.models.enums import UserRole
from app.models.period import ReportingPeriod
from app.models.template import ReportTemplate, ReportTemplateVersion
from app.models.user import User

router = APIRouter(prefix="/admin", tags=["admin-catalog"])

_ADMIN_ONLY = (UserRole.SYSTEM_ADMIN,)


class TemplateVersionIn(BaseModel):
    template_code: str
    template_name: str
    version_no: int
    effective_from: date
    effective_to: date | None = None
    required_sheet_names: list[str] = []
    max_file_size_bytes: int = 10 * 1024 * 1024
    sample_file_path: str | None = None


class ReportingPeriodIn(BaseModel):
    code: str
    name: str
    period_type: str
    year: int
    start_date: date
    end_date: date


@router.post("/templates", status_code=status.HTTP_201_CREATED)
def create_template_version(
    payload: TemplateVersionIn,
    db: Session = Depends(get_db),
    _user: User = Depends(require_roles(*_ADMIN_ONLY)),
) -> dict:
    template = db.query(ReportTemplate).filter_by(code=payload.template_code).one_or_none()
    if template is None:
        template = ReportTemplate(id=uuid.uuid4(), code=payload.template_code, name=payload.template_name)
        db.add(template)
        db.flush()

    version = ReportTemplateVersion(
        id=uuid.uuid4(),
        template_id=template.id,
        version_no=payload.version_no,
        sample_file_path=payload.sample_file_path,
        effective_from=payload.effective_from,
        effective_to=payload.effective_to,
        required_sheet_names=payload.required_sheet_names,
        max_file_size_bytes=payload.max_file_size_bytes,
    )
    db.add(version)
    db.commit()
    return {"template_id": str(template.id), "template_version_id": str(version.id)}


@router.post("/reporting-periods", status_code=status.HTTP_201_CREATED)
def create_reporting_period(
    payload: ReportingPeriodIn,
    db: Session = Depends(get_db),
    _user: User = Depends(require_roles(*_ADMIN_ONLY)),
) -> dict:
    period = ReportingPeriod(
        id=uuid.uuid4(),
        code=payload.code,
        name=payload.name,
        period_type=payload.period_type,
        year=payload.year,
        start_date=payload.start_date,
        end_date=payload.end_date,
    )
    db.add(period)
    db.commit()
    return {"reporting_period_id": str(period.id)}
