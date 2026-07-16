import uuid

from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from app.api.deps import require_roles
from app.db.session import get_db
from app.models.enums import UserRole
from app.models.organization import Organization
from app.models.submission import Submission
from app.models.user import User
from app.schemas.submission import MissingOrganizationOut, ReportingProgressOut

router = APIRouter(prefix="/admin", tags=["admin-progress"])
_VIEW_ROLES = (UserRole.SYSTEM_ADMIN, UserRole.REPORT_MANAGER, UserRole.VIEWER)


def _submitted_organization_ids(db: Session, template_id: uuid.UUID, reporting_period_id: uuid.UUID) -> set[uuid.UUID]:
    rows = (
        db.query(Submission.organization_id)
        .filter(Submission.template_id == template_id, Submission.reporting_period_id == reporting_period_id)
        .all()
    )
    return {row[0] for row in rows}


@router.get("/reporting-progress", response_model=ReportingProgressOut)
def reporting_progress(
    template_id: uuid.UUID,
    reporting_period_id: uuid.UUID,
    db: Session = Depends(get_db),
    _user: User = Depends(require_roles(*_VIEW_ROLES)),
) -> ReportingProgressOut:
    total = db.query(Organization).filter_by(is_active=True).count()
    submitted_ids = _submitted_organization_ids(db, template_id, reporting_period_id)
    return ReportingProgressOut(
        total_organizations=total,
        submitted_count=len(submitted_ids),
        missing_count=total - len(submitted_ids),
    )


@router.get("/missing-organizations", response_model=list[MissingOrganizationOut])
def missing_organizations(
    template_id: uuid.UUID,
    reporting_period_id: uuid.UUID,
    db: Session = Depends(get_db),
    _user: User = Depends(require_roles(*_VIEW_ROLES)),
) -> list[MissingOrganizationOut]:
    submitted_ids = _submitted_organization_ids(db, template_id, reporting_period_id)
    organizations = db.query(Organization).filter_by(is_active=True).all()
    missing = [org for org in organizations if org.id not in submitted_ids]
    return [MissingOrganizationOut.model_validate(org) for org in missing]
