from datetime import datetime, timezone
from typing import Any, Optional

from sqlalchemy import JSON, Boolean, DateTime, ForeignKey, Integer, String, Text, UniqueConstraint
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import Mapped, mapped_column, relationship

from .db import Base

JsonType = JSON().with_variant(JSONB(), "postgresql")


def now() -> datetime:
    return datetime.now(timezone.utc)


class Unit(Base):
    """Đơn vị: CDC hoặc Trạm Y tế (có thể thêm cấp trung gian qua parent_id)."""

    __tablename__ = "units"

    id: Mapped[int] = mapped_column(primary_key=True)
    code: Mapped[str] = mapped_column(String(32), unique=True)
    name: Mapped[str] = mapped_column(String(255))
    level: Mapped[str] = mapped_column(String(16), default="TRAM")  # CDC | TRAM
    parent_id: Mapped[Optional[int]] = mapped_column(ForeignKey("units.id"))
    address: Mapped[Optional[str]] = mapped_column(String(255))
    active: Mapped[bool] = mapped_column(Boolean, default=True)


class User(Base):
    __tablename__ = "users"

    id: Mapped[int] = mapped_column(primary_key=True)
    username: Mapped[str] = mapped_column(String(64), unique=True)
    full_name: Mapped[str] = mapped_column(String(255))
    password_hash: Mapped[str] = mapped_column(String(255))
    role: Mapped[str] = mapped_column(String(16))  # admin | cdc | tram
    unit_id: Mapped[Optional[int]] = mapped_column(ForeignKey("units.id"))
    active: Mapped[bool] = mapped_column(Boolean, default=True)

    unit: Mapped[Optional[Unit]] = relationship()


class Template(Base):
    """Mẫu báo cáo, sinh ra từ file Excel admin tải lên."""

    __tablename__ = "templates"

    id: Mapped[int] = mapped_column(primary_key=True)
    code: Mapped[str] = mapped_column(String(32), unique=True)
    name: Mapped[str] = mapped_column(String(255))
    description: Mapped[Optional[str]] = mapped_column(Text)
    frequency: Mapped[str] = mapped_column(String(16), default="month")  # month | quarter | year
    source_filename: Mapped[Optional[str]] = mapped_column(String(255))
    active: Mapped[bool] = mapped_column(Boolean, default=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now)

    fields: Mapped[list["TemplateField"]] = relationship(
        back_populates="template", cascade="all, delete-orphan", order_by="TemplateField.order"
    )


class TemplateField(Base):
    __tablename__ = "template_fields"
    __table_args__ = (UniqueConstraint("template_id", "code"),)

    id: Mapped[int] = mapped_column(primary_key=True)
    template_id: Mapped[int] = mapped_column(ForeignKey("templates.id", ondelete="CASCADE"))
    code: Mapped[str] = mapped_column(String(64))
    label: Mapped[str] = mapped_column(String(255))
    group: Mapped[Optional[str]] = mapped_column(String(255))
    unit_label: Mapped[Optional[str]] = mapped_column(String(64))
    data_type: Mapped[str] = mapped_column(String(16), default="int")  # int | number | text | formula
    aggregate: Mapped[str] = mapped_column(String(16), default="sum")  # sum | avg | max | min | none
    required: Mapped[bool] = mapped_column(Boolean, default=False)
    formula: Mapped[Optional[str]] = mapped_column(String(255))
    order: Mapped[int] = mapped_column(Integer, default=0)

    template: Mapped[Template] = relationship(back_populates="fields")


class Report(Base):
    """Báo cáo của một Trạm Y tế cho một kỳ."""

    __tablename__ = "reports"
    __table_args__ = (UniqueConstraint("template_id", "unit_id", "period"),)

    id: Mapped[int] = mapped_column(primary_key=True)
    template_id: Mapped[int] = mapped_column(ForeignKey("templates.id", ondelete="CASCADE"))
    unit_id: Mapped[int] = mapped_column(ForeignKey("units.id"))
    period: Mapped[str] = mapped_column(String(16))  # 2026-11 | 2026-Q4 | 2026
    status: Mapped[str] = mapped_column(String(16), default="draft")  # draft | submitted | approved | returned
    values: Mapped[dict[str, Any]] = mapped_column(JsonType, default=dict)
    note: Mapped[Optional[str]] = mapped_column(Text)
    review_note: Mapped[Optional[str]] = mapped_column(Text)
    submitted_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True))
    reviewed_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True))
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now, onupdate=now)

    template: Mapped[Template] = relationship()
    unit: Mapped[Unit] = relationship()


class Reconciliation(Base):
    """Kết quả đối soát số liệu giữa file PDF và dữ liệu trên hệ thống."""

    __tablename__ = "reconciliations"

    id: Mapped[int] = mapped_column(primary_key=True)
    template_id: Mapped[int] = mapped_column(ForeignKey("templates.id", ondelete="CASCADE"))
    period: Mapped[str] = mapped_column(String(16))
    unit_id: Mapped[Optional[int]] = mapped_column(ForeignKey("units.id"))  # None = số tổng hợp CDC
    filename: Mapped[str] = mapped_column(String(255))
    summary: Mapped[dict[str, Any]] = mapped_column(JsonType, default=dict)
    results: Mapped[list[dict[str, Any]]] = mapped_column(JsonType, default=list)
    created_by: Mapped[Optional[int]] = mapped_column(ForeignKey("users.id"))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now)

    template: Mapped[Template] = relationship()
    unit: Mapped[Optional[Unit]] = relationship()
