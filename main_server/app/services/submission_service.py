"""Nghiệp vụ tạo/nộp lại báo cáo — chống trùng + quản lý phiên bản.

Dùng chung bởi API nộp trực tiếp (`api/v1/submission.py`) và dịch vụ đồng bộ
từ máy chủ phụ (`services/relay_sync.py`) để đảm bảo đúng 1 bộ quy tắc
nghiệp vụ áp dụng cho cả 2 nguồn tiếp nhận — xem docs/06-dedup-idempotency.md.
"""

from __future__ import annotations

import uuid
from dataclasses import dataclass
from datetime import datetime

from sqlalchemy import update
from sqlalchemy.orm import Session

from app.models.enums import BusinessStatus, SubmissionSource
from app.models.relay import IdempotencyRecord
from app.models.submission import Submission, SubmissionFile, SubmissionStatusHistory, SubmissionVersion
from app.services.receipt_code import generate_receipt_code


def business_key_for(organization_id: uuid.UUID, template_id: uuid.UUID, reporting_period_id: uuid.UUID) -> str:
    return f"{organization_id}:{template_id}:{reporting_period_id}"


@dataclass
class IncomingFile:
    original_filename: str
    stored_filename: str
    storage_path: str
    file_size: int
    checksum_sha256: str
    mime_type: str


@dataclass
class SubmissionResult:
    submission: Submission
    version: SubmissionVersion
    created: bool  # False nếu đây là kết quả replay từ idempotency_key đã tồn tại


def find_replay(db: Session, idempotency_key: str) -> SubmissionResult | None:
    record = db.query(IdempotencyRecord).filter_by(idempotency_key=idempotency_key).one_or_none()
    if record is None:
        return None
    version = db.get(SubmissionVersion, record.version_id)
    submission = db.get(Submission, record.submission_id)
    return SubmissionResult(submission=submission, version=version, created=False)


def create_or_resubmit(
    db: Session,
    *,
    organization_id: uuid.UUID,
    template_id: uuid.UUID,
    reporting_period_id: uuid.UUID,
    template_version_id: uuid.UUID,
    idempotency_key: str,
    file: IncomingFile,
    submitted_at: datetime,
    source: SubmissionSource,
    submitter_name: str,
    submitter_phone: str,
    submitter_email: str | None,
    note: str | None,
    ip_address: str | None,
    user_agent: str | None,
    changed_by: str,
    preset_receipt_code: str | None = None,
) -> SubmissionResult:
    """Tạo submission mới hoặc thêm version mới cho business_key đã tồn tại.

    Không commit transaction — người gọi chịu trách nhiệm commit/rollback để
    có thể gộp chung với các thao tác khác (vd ghi audit log của tầng gọi).
    """
    replay = find_replay(db, idempotency_key)
    if replay is not None:
        return replay

    business_key = business_key_for(organization_id, template_id, reporting_period_id)
    submission = db.query(Submission).filter_by(business_key=business_key).one_or_none()

    old_status: str | None = None
    if submission is None:
        submission = Submission(
            id=uuid.uuid4(),
            organization_id=organization_id,
            template_id=template_id,
            reporting_period_id=reporting_period_id,
            business_key=business_key,
            current_version_no=1,
            effective_version_no=1,
            business_status=BusinessStatus.RECEIVED,
            receipt_code=preset_receipt_code or generate_receipt_code(db),
            source=source,
            submitter_name=submitter_name,
            submitter_phone=submitter_phone,
            submitter_email=submitter_email,
            note=note,
            first_submitted_at=submitted_at,
            last_submitted_at=submitted_at,
        )
        db.add(submission)
        db.flush()
        version_no = 1
    else:
        old_status = submission.business_status.value
        version_no = submission.current_version_no + 1
        submission.current_version_no = version_no
        submission.effective_version_no = version_no
        submission.business_status = BusinessStatus.RECEIVED
        submission.submitter_name = submitter_name
        submission.submitter_phone = submitter_phone
        submission.submitter_email = submitter_email
        submission.note = note
        submission.last_submitted_at = submitted_at
        db.execute(
            update(SubmissionVersion)
            .where(SubmissionVersion.submission_id == submission.id)
            .values(is_effective=False)
        )

    version = SubmissionVersion(
        id=uuid.uuid4(),
        submission_id=submission.id,
        version_no=version_no,
        template_version_id=template_version_id,
        idempotency_key=idempotency_key,
        # Mã người nộp lần này thực sự đã cầm: nếu relay đã cấp trước
        # (preset_receipt_code) thì giữ nguyên mã đó dù có thể khác mã chính
        # thức của cả nhóm — không bao giờ để mã người dùng đã nhận bị "mồ côi".
        issued_receipt_code=preset_receipt_code or submission.receipt_code,
        file_checksum=file.checksum_sha256,
        submitted_at=submitted_at,
        source=source,
        submitter_name=submitter_name,
        submitter_phone=submitter_phone,
        submitter_email=submitter_email,
        note=note,
        ip_address=ip_address,
        user_agent=user_agent,
        is_effective=True,
    )
    db.add(version)
    db.flush()

    db.add(
        SubmissionFile(
            version_id=version.id,
            original_filename=file.original_filename,
            stored_filename=file.stored_filename,
            storage_path=file.storage_path,
            file_size=file.file_size,
            checksum_sha256=file.checksum_sha256,
            mime_type=file.mime_type,
        )
    )
    db.add(
        SubmissionStatusHistory(
            submission_id=submission.id,
            old_status=old_status,
            new_status=BusinessStatus.RECEIVED.value,
            changed_by=changed_by,
            reason="resubmission" if old_status else "initial_submission",
        )
    )
    db.add(
        IdempotencyRecord(
            idempotency_key=idempotency_key,
            submission_id=submission.id,
            version_id=version.id,
            response_snapshot={
                "submission_id": str(submission.id),
                "receipt_code": submission.receipt_code,
                "version_no": version_no,
                "status": submission.business_status.value,
            },
        )
    )
    db.flush()

    return SubmissionResult(submission=submission, version=version, created=True)
