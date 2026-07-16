import uuid

from fastapi import APIRouter, Depends, HTTPException, Query, status
from fastapi.responses import FileResponse
from sqlalchemy.orm import Session

from app.api.deps import require_roles
from app.core.config import get_settings
from app.db.session import get_db
from app.models.enums import BusinessStatus, ReviewResult, UserRole
from app.models.submission import Submission, SubmissionFile, SubmissionReview, SubmissionStatusHistory
from app.models.user import User
from app.schemas.submission import (
    ReviewIn,
    SetEffectiveIn,
    SubmissionDetailOut,
    SubmissionListItem,
    SubmissionVersionOut,
)

router = APIRouter(prefix="/admin", tags=["admin-submissions"])
settings = get_settings()

_VIEW_ROLES = (UserRole.SYSTEM_ADMIN, UserRole.REPORT_MANAGER, UserRole.VIEWER)
_MANAGE_ROLES = (UserRole.SYSTEM_ADMIN, UserRole.REPORT_MANAGER)


@router.get("/submissions", response_model=list[SubmissionListItem])
def list_submissions(
    organization_id: uuid.UUID | None = None,
    template_id: uuid.UUID | None = None,
    reporting_period_id: uuid.UUID | None = None,
    status_filter: BusinessStatus | None = Query(None, alias="status"),
    page: int = Query(1, ge=1),
    page_size: int = Query(20, ge=1, le=200),
    db: Session = Depends(get_db),
    _user: User = Depends(require_roles(*_VIEW_ROLES)),
) -> list[SubmissionListItem]:
    query = db.query(Submission)
    if organization_id:
        query = query.filter(Submission.organization_id == organization_id)
    if template_id:
        query = query.filter(Submission.template_id == template_id)
    if reporting_period_id:
        query = query.filter(Submission.reporting_period_id == reporting_period_id)
    if status_filter:
        query = query.filter(Submission.business_status == status_filter)

    query = query.order_by(Submission.last_submitted_at.desc())
    items = query.offset((page - 1) * page_size).limit(page_size).all()
    return [SubmissionListItem.model_validate(item) for item in items]


def _get_submission_or_404(db: Session, submission_id: uuid.UUID) -> Submission:
    submission = db.get(Submission, submission_id)
    if submission is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Không tìm thấy báo cáo")
    return submission


@router.get("/submissions/{submission_id}", response_model=SubmissionDetailOut)
def get_submission_detail(
    submission_id: uuid.UUID,
    db: Session = Depends(get_db),
    _user: User = Depends(require_roles(*_VIEW_ROLES)),
) -> SubmissionDetailOut:
    submission = _get_submission_or_404(db, submission_id)

    version_items = []
    for version in submission.versions:
        version_items.append(
            SubmissionVersionOut(
                id=version.id,
                version_no=version.version_no,
                file_checksum=version.file_checksum,
                submitted_at=version.submitted_at,
                source=version.source,
                submitter_name=version.submitter_name,
                submitter_phone=version.submitter_phone,
                is_effective=version.is_effective,
                original_filename=version.file.original_filename if version.file else None,
                file_size=version.file.file_size if version.file else None,
            )
        )

    return SubmissionDetailOut(
        **SubmissionListItem.model_validate(submission).model_dump(),
        note=submission.note,
        first_submitted_at=submission.first_submitted_at,
        versions=version_items,
    )


@router.get("/submissions/{submission_id}/download")
def download_submission_file(
    submission_id: uuid.UUID,
    version_no: int | None = None,
    db: Session = Depends(get_db),
    _user: User = Depends(require_roles(*_VIEW_ROLES)),
) -> FileResponse:
    submission = _get_submission_or_404(db, submission_id)
    target_version_no = version_no or submission.effective_version_no

    version = next((v for v in submission.versions if v.version_no == target_version_no), None)
    if version is None or version.file is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Không tìm thấy file của phiên bản này")

    file_record: SubmissionFile = version.file
    absolute_path = settings.STORAGE_ROOT / file_record.storage_path
    if not absolute_path.exists():
        raise HTTPException(status.HTTP_404_NOT_FOUND, "File không còn tồn tại trên kho lưu trữ")

    return FileResponse(
        absolute_path,
        media_type=file_record.mime_type,
        filename=file_record.original_filename,
    )


@router.post("/submissions/{submission_id}/review", response_model=SubmissionDetailOut)
def review_submission(
    submission_id: uuid.UUID,
    payload: ReviewIn,
    db: Session = Depends(get_db),
    user: User = Depends(require_roles(*_MANAGE_ROLES)),
) -> SubmissionDetailOut:
    submission = _get_submission_or_404(db, submission_id)
    try:
        result = ReviewResult(payload.result)
    except ValueError as exc:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, "Kết quả kiểm tra không hợp lệ") from exc

    target_version_no = payload.version_no or submission.effective_version_no
    version = next((v for v in submission.versions if v.version_no == target_version_no), None)

    old_status = submission.business_status.value
    new_status = BusinessStatus(result.value)
    submission.business_status = new_status

    db.add(
        SubmissionReview(
            submission_id=submission.id,
            version_id=version.id if version else None,
            reviewer_user_id=user.id,
            result=result,
            comment=payload.comment,
        )
    )
    db.add(
        SubmissionStatusHistory(
            submission_id=submission.id,
            old_status=old_status,
            new_status=new_status.value,
            changed_by=str(user.id),
            reason=payload.comment,
        )
    )
    db.commit()
    db.refresh(submission)
    return get_submission_detail(submission_id, db=db, _user=user)


@router.post("/submissions/{submission_id}/set-effective", response_model=SubmissionDetailOut)
def set_effective_version(
    submission_id: uuid.UUID,
    payload: SetEffectiveIn,
    db: Session = Depends(get_db),
    user: User = Depends(require_roles(*_MANAGE_ROLES)),
) -> SubmissionDetailOut:
    submission = _get_submission_or_404(db, submission_id)
    target = next((v for v in submission.versions if v.version_no == payload.version_no), None)
    if target is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Không tìm thấy phiên bản này")

    for version in submission.versions:
        version.is_effective = version.version_no == payload.version_no
    submission.effective_version_no = payload.version_no
    db.commit()

    return get_submission_detail(submission_id, db=db, _user=user)
