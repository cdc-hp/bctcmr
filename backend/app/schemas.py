from datetime import datetime
from typing import Any, Literal, Optional

from pydantic import BaseModel, ConfigDict, Field


class ORM(BaseModel):
    model_config = ConfigDict(from_attributes=True)


class UnitIn(BaseModel):
    code: str = Field(min_length=1, max_length=32)
    name: str = Field(min_length=1, max_length=255)
    level: Literal["CDC", "TRAM"] = "TRAM"
    parent_id: Optional[int] = None
    address: Optional[str] = None
    active: bool = True


class UnitOut(ORM):
    id: int
    code: str
    name: str
    level: str
    parent_id: Optional[int]
    address: Optional[str]
    active: bool


class UserIn(BaseModel):
    username: str = Field(min_length=3, max_length=64)
    full_name: str
    password: Optional[str] = None
    role: Literal["admin", "cdc", "tram"]
    unit_id: Optional[int] = None
    active: bool = True


class UserOut(ORM):
    id: int
    username: str
    full_name: str
    role: str
    unit_id: Optional[int]
    active: bool
    unit: Optional[UnitOut] = None


class FieldIn(BaseModel):
    code: str = Field(min_length=1, max_length=64)
    label: str = Field(min_length=1, max_length=255)
    group: Optional[str] = None
    unit_label: Optional[str] = None
    data_type: Literal["int", "number", "text", "formula"] = "int"
    aggregate: Literal["sum", "avg", "max", "min", "none"] = "sum"
    required: bool = False
    formula: Optional[str] = None


class FieldOut(FieldIn, ORM):
    id: int
    order: int


class TemplateIn(BaseModel):
    code: str = Field(min_length=1, max_length=32)
    name: str = Field(min_length=1, max_length=255)
    description: Optional[str] = None
    frequency: Literal["month", "quarter", "year"] = "month"
    source_filename: Optional[str] = None
    active: bool = True
    fields: list[FieldIn]


class TemplateOut(ORM):
    id: int
    code: str
    name: str
    description: Optional[str]
    frequency: str
    source_filename: Optional[str]
    active: bool
    created_at: datetime
    fields: list[FieldOut]


class TemplatePreview(BaseModel):
    code: str
    name: str
    description: Optional[str] = None
    frequency: str = "month"
    source_filename: Optional[str] = None
    fields: list[FieldIn]
    warnings: list[str] = []


class ReportIn(BaseModel):
    template_id: int
    period: str
    values: dict[str, Any] = {}
    note: Optional[str] = None
    unit_id: Optional[int] = None  # CDC/admin có thể nhập hộ


class ReportOut(ORM):
    id: int
    template_id: int
    unit_id: int
    period: str
    status: str
    values: dict[str, Any]
    note: Optional[str]
    review_note: Optional[str]
    submitted_at: Optional[datetime]
    reviewed_at: Optional[datetime]
    updated_at: datetime
    unit: UnitOut


class ReviewIn(BaseModel):
    action: Literal["approve", "return"]
    note: Optional[str] = None


class ReconciliationOut(ORM):
    id: int
    template_id: int
    period: str
    unit_id: Optional[int]
    filename: str
    summary: dict[str, Any]
    results: list[dict[str, Any]]
    created_at: datetime
    unit: Optional[UnitOut] = None
