import uuid
from datetime import datetime

from sqlalchemy import BigInteger, Boolean, DateTime, Enum, ForeignKey, Integer, String, Text
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db.base import Base, TimestampMixin, UUIDPKMixin, utcnow
from app.models.enums import BusinessStatus, ReviewResult, SubmissionSource


class Submission(UUIDPKMixin, Base):
    """Nhóm nộp báo cáo theo business_key (org+template+period). Đại diện 'phiên bản đang hiệu lực'."""

    __tablename__ = "submissions"

    organization_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("organizations.id"), index=True)
    template_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("report_templates.id"), index=True)
    reporting_period_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("reporting_periods.id"), index=True)
    business_key: Mapped[str] = mapped_column(String(300), unique=True, index=True)

    current_version_no: Mapped[int] = mapped_column(Integer, default=1)
    effective_version_no: Mapped[int] = mapped_column(Integer, default=1)
    business_status: Mapped[BusinessStatus] = mapped_column(
        Enum(BusinessStatus, name="business_status"), default=BusinessStatus.RECEIVED
    )
    receipt_code: Mapped[str] = mapped_column(String(50), unique=True, index=True)
    source: Mapped[SubmissionSource] = mapped_column(Enum(SubmissionSource, name="submission_source"))

    submitter_name: Mapped[str] = mapped_column(String(255))
    submitter_phone: Mapped[str] = mapped_column(String(50))
    submitter_email: Mapped[str | None] = mapped_column(String(255), nullable=True)
    note: Mapped[str | None] = mapped_column(Text, nullable=True)

    first_submitted_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)
    last_submitted_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)

    versions: Mapped[list["SubmissionVersion"]] = relationship(
        back_populates="submission", order_by="SubmissionVersion.version_no"
    )
    status_history: Mapped[list["SubmissionStatusHistory"]] = relationship(back_populates="submission")


class SubmissionVersion(UUIDPKMixin, Base):
    """Một lần nộp (hoặc nộp lại) cụ thể."""

    __tablename__ = "submission_versions"

    submission_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("submissions.id"), index=True)
    version_no: Mapped[int] = mapped_column(Integer)
    template_version_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("report_template_versions.id"))
    idempotency_key: Mapped[str] = mapped_column(String(100), unique=True, index=True)
    # Mã tiếp nhận mà NGƯỜI NỘP thực sự đã nhận được ở lần nộp này — có thể
    # khác submissions.receipt_code (mã "chính thức" của cả nhóm business_key)
    # khi bản nộp này đến từ máy chủ phụ và hoá ra lại thuộc 1 nhóm đã tồn
    # tại (relay cấp mã trước khi biết main sẽ ghép vào nhóm nào). Không bao
    # giờ được để mã người dùng đã cầm trở thành không tra cứu được — xem
    # docs/07-receipt-code.md mục 7.2.
    issued_receipt_code: Mapped[str] = mapped_column(String(50), index=True)
    file_checksum: Mapped[str] = mapped_column(String(64), index=True)
    submitted_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)
    source: Mapped[SubmissionSource] = mapped_column(Enum(SubmissionSource, name="submission_source"))

    submitter_name: Mapped[str] = mapped_column(String(255))
    submitter_phone: Mapped[str] = mapped_column(String(50))
    submitter_email: Mapped[str | None] = mapped_column(String(255), nullable=True)
    note: Mapped[str | None] = mapped_column(Text, nullable=True)

    ip_address: Mapped[str | None] = mapped_column(String(64), nullable=True)
    user_agent: Mapped[str | None] = mapped_column(String(500), nullable=True)
    is_effective: Mapped[bool] = mapped_column(Boolean, default=True)

    submission: Mapped["Submission"] = relationship(back_populates="versions")
    file: Mapped["SubmissionFile"] = relationship(back_populates="version", uselist=False)
    reviews: Mapped[list["SubmissionReview"]] = relationship(back_populates="version")


class SubmissionFile(UUIDPKMixin, TimestampMixin, Base):
    __tablename__ = "submission_files"

    version_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("submission_versions.id"), unique=True, index=True)
    original_filename: Mapped[str] = mapped_column(String(255))
    stored_filename: Mapped[str] = mapped_column(String(100))
    storage_path: Mapped[str] = mapped_column(String(500))
    file_size: Mapped[int] = mapped_column(BigInteger)
    checksum_sha256: Mapped[str] = mapped_column(String(64))
    mime_type: Mapped[str] = mapped_column(String(150))

    version: Mapped["SubmissionVersion"] = relationship(back_populates="file")


class SubmissionReview(UUIDPKMixin, Base):
    __tablename__ = "submission_reviews"

    submission_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("submissions.id"), index=True)
    version_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("submission_versions.id"), nullable=True)
    reviewer_user_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id"))
    result: Mapped[ReviewResult] = mapped_column(Enum(ReviewResult, name="review_result"))
    comment: Mapped[str | None] = mapped_column(Text, nullable=True)
    reviewed_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)

    version: Mapped["SubmissionVersion"] = relationship(back_populates="reviews")


class SubmissionStatusHistory(UUIDPKMixin, Base):
    __tablename__ = "submission_status_history"

    submission_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("submissions.id"), index=True)
    old_status: Mapped[str | None] = mapped_column(String(50), nullable=True)
    new_status: Mapped[str] = mapped_column(String(50))
    changed_by: Mapped[str] = mapped_column(String(100))
    changed_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)
    reason: Mapped[str | None] = mapped_column(String(500), nullable=True)

    submission: Mapped["Submission"] = relationship(back_populates="status_history")
