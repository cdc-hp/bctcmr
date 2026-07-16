import uuid
from datetime import date

from sqlalchemy import Boolean, Date, ForeignKey, Integer, String
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db.base import Base, TimestampMixin, UUIDPKMixin


class ReportTemplate(UUIDPKMixin, TimestampMixin, Base):
    __tablename__ = "report_templates"

    code: Mapped[str] = mapped_column(String(50), unique=True, index=True)
    name: Mapped[str] = mapped_column(String(255))
    is_active: Mapped[bool] = mapped_column(Boolean, default=True)

    versions: Mapped[list["ReportTemplateVersion"]] = relationship(back_populates="template")


class ReportTemplateVersion(UUIDPKMixin, TimestampMixin, Base):
    __tablename__ = "report_template_versions"

    template_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("report_templates.id"), index=True)
    version_no: Mapped[int] = mapped_column(Integer)
    sample_file_path: Mapped[str | None] = mapped_column(String(500), nullable=True)
    effective_from: Mapped[date] = mapped_column(Date)
    effective_to: Mapped[date | None] = mapped_column(Date, nullable=True)
    required_sheet_names: Mapped[list[str]] = mapped_column(JSONB, default=list)
    max_file_size_bytes: Mapped[int] = mapped_column(Integer, default=10 * 1024 * 1024)
    filename_pattern: Mapped[str | None] = mapped_column(String(255), nullable=True)
    is_active: Mapped[bool] = mapped_column(Boolean, default=True)

    template: Mapped["ReportTemplate"] = relationship(back_populates="versions")
