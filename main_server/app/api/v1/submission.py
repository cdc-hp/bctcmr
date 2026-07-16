import uuid
from datetime import date, datetime, timezone

from fastapi import APIRouter, Depends, File, Form, Header, HTTPException, Request, UploadFile, status
from sqlalchemy import or_
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.core.rate_limit import limiter
from app.db.session import get_db
from app.models.enums import SubmissionSource
from app.models.organization import Organization
from app.models.period import ReportingPeriod
from app.models.submission import Submission, SubmissionVersion
from app.models.template import ReportTemplate, ReportTemplateVersion
from app.schemas.submission import (
    OrganizationOut,
    ReceiptLookupOut,
    ReportingPeriodOut,
    SubmissionConfigOut,
    SubmissionUploadResult,
    TemplateOut,
)
from app.services.file_validation import FileValidationError, save_and_validate_upload
from app.services.security_stubs import scan_file, verify_captcha
from app.services.submission_service import IncomingFile, create_or_resubmit

router = APIRouter(tags=["submission"])
settings = get_settings()


def _active_template_version(db: Session, template_id: uuid.UUID) -> ReportTemplateVersion | None:
    today = date.today()
    return (
        db.query(ReportTemplateVersion)
        .filter(
            ReportTemplateVersion.template_id == template_id,
            ReportTemplateVersion.is_active.is_(True),
            ReportTemplateVersion.effective_from <= today,
            or_(ReportTemplateVersion.effective_to.is_(None), ReportTemplateVersion.effective_to >= today),
        )
        .order_by(ReportTemplateVersion.version_no.desc())
        .first()
    )


@router.get("/submission/config", response_model=SubmissionConfigOut)
def get_submission_config(db: Session = Depends(get_db)) -> SubmissionConfigOut:
    organizations = db.query(Organization).filter_by(is_active=True).order_by(Organization.name).all()
    periods = db.query(ReportingPeriod).filter_by(is_active=True).order_by(ReportingPeriod.start_date.desc()).all()
    templates = db.query(ReportTemplate).filter_by(is_active=True).order_by(ReportTemplate.name).all()

    template_items: list[TemplateOut] = []
    for template in templates:
        version = _active_template_version(db, template.id)
        if version is None:
            continue
        template_items.append(
            TemplateOut(
                id=template.id,
                code=template.code,
                name=template.name,
                max_file_size_bytes=version.max_file_size_bytes,
                allowed_extensions=list(settings.ALLOWED_UPLOAD_EXTENSIONS),
            )
        )

    return SubmissionConfigOut(
        organizations=[OrganizationOut.model_validate(o) for o in organizations],
        templates=template_items,
        reporting_periods=[ReportingPeriodOut.model_validate(p) for p in periods],
        captcha_enabled=settings.CAPTCHA_ENABLED,
    )


@router.post("/submission/upload", response_model=SubmissionUploadResult, status_code=status.HTTP_201_CREATED)
@limiter.limit(settings.RATE_LIMIT_UPLOAD)
def upload_submission(
    request: Request,
    organization_id: uuid.UUID = Form(...),
    template_id: uuid.UUID = Form(...),
    reporting_period_id: uuid.UUID = Form(...),
    submitter_name: str = Form(...),
    submitter_phone: str = Form(...),
    submitter_email: str | None = Form(None),
    note: str | None = Form(None),
    captcha_token: str | None = Form(None),
    file: UploadFile = File(...),
    idempotency_key: str = Header(..., alias="Idempotency-Key"),
    db: Session = Depends(get_db),
) -> SubmissionUploadResult:
    if not verify_captcha(captcha_token):
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "Xác thực CAPTCHA không hợp lệ")

    organization = db.get(Organization, organization_id)
    if organization is None or not organization.is_active:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, "Đơn vị báo cáo không hợp lệ")

    period = db.get(ReportingPeriod, reporting_period_id)
    if period is None or not period.is_active:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, "Kỳ báo cáo không hợp lệ")

    template_version = _active_template_version(db, template_id)
    if template_version is None:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, "Biểu mẫu không hợp lệ hoặc đã hết hiệu lực")

    try:
        validated = save_and_validate_upload(
            file,
            max_file_size_bytes=template_version.max_file_size_bytes,
            allowed_extensions=settings.ALLOWED_UPLOAD_EXTENSIONS,
            required_sheet_names=template_version.required_sheet_names or [],
            storage_root=settings.STORAGE_ROOT,
        )
    except FileValidationError as exc:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, str(exc)) from exc

    scan_result = scan_file(str(validated.absolute_path))
    if not scan_result.clean:
        validated.absolute_path.unlink(missing_ok=True)
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, "File bị từ chối do kiểm tra an toàn")

    incoming_file = IncomingFile(
        original_filename=validated.original_filename,
        stored_filename=validated.stored_filename,
        storage_path=validated.storage_path,
        file_size=validated.file_size,
        checksum_sha256=validated.checksum_sha256,
        mime_type=validated.mime_type,
    )

    result = create_or_resubmit(
        db,
        organization_id=organization_id,
        template_id=template_id,
        reporting_period_id=reporting_period_id,
        template_version_id=template_version.id,
        idempotency_key=idempotency_key,
        file=incoming_file,
        submitted_at=datetime.now(timezone.utc),
        source=SubmissionSource.MAIN_SERVER,
        submitter_name=submitter_name,
        submitter_phone=submitter_phone,
        submitter_email=submitter_email,
        note=note,
        ip_address=request.client.host if request.client else None,
        user_agent=request.headers.get("user-agent"),
        changed_by="SYSTEM",
    )
    db.commit()

    return SubmissionUploadResult(
        submission_id=result.submission.id,
        receipt_code=result.submission.receipt_code,
        version_no=result.version.version_no,
        status=result.submission.business_status,
    )


@router.get("/submission/receipt/{receipt_code}", response_model=ReceiptLookupOut)
def lookup_receipt(receipt_code: str, db: Session = Depends(get_db)) -> ReceiptLookupOut:
    submission = db.query(Submission).filter_by(receipt_code=receipt_code).one_or_none()
    if submission is None:
        # Mã này có thể là mã relay đã cấp cho 1 version cụ thể mà sau đó
        # được ghép vào 1 nhóm business_key đã tồn tại (mã chính thức của
        # nhóm khác đi) — tra thêm theo issued_receipt_code để không bao giờ
        # báo "không tìm thấy" với mã người dùng thực sự đã cầm.
        version = db.query(SubmissionVersion).filter_by(issued_receipt_code=receipt_code).one_or_none()
        submission = db.get(Submission, version.submission_id) if version else None

    if submission is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Không tìm thấy mã tiếp nhận")

    organization = db.get(Organization, submission.organization_id)
    return ReceiptLookupOut(
        receipt_code=submission.receipt_code,
        status=submission.business_status,
        submitted_at=submission.last_submitted_at,
        organization_name=organization.name if organization else "",
    )
