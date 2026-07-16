import uuid
from datetime import datetime

from pydantic import BaseModel, ConfigDict

from app.models.enums import BusinessStatus, SubmissionSource


class OrganizationOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: uuid.UUID
    code: str
    name: str


class TemplateOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: uuid.UUID
    code: str
    name: str
    max_file_size_bytes: int
    allowed_extensions: list[str]


class ReportingPeriodOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: uuid.UUID
    code: str
    name: str


class SubmissionConfigOut(BaseModel):
    organizations: list[OrganizationOut]
    templates: list[TemplateOut]
    reporting_periods: list[ReportingPeriodOut]
    captcha_enabled: bool


class SubmissionUploadResult(BaseModel):
    submission_id: uuid.UUID
    receipt_code: str
    version_no: int
    status: BusinessStatus


class ReceiptLookupOut(BaseModel):
    receipt_code: str
    status: BusinessStatus
    submitted_at: datetime
    organization_name: str


class SubmissionListItem(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: uuid.UUID
    receipt_code: str
    organization_id: uuid.UUID
    template_id: uuid.UUID
    reporting_period_id: uuid.UUID
    business_status: BusinessStatus
    source: SubmissionSource
    current_version_no: int
    effective_version_no: int
    submitter_name: str
    last_submitted_at: datetime


class SubmissionVersionOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: uuid.UUID
    version_no: int
    file_checksum: str
    submitted_at: datetime
    source: SubmissionSource
    submitter_name: str
    submitter_phone: str
    is_effective: bool
    original_filename: str | None = None
    file_size: int | None = None


class SubmissionDetailOut(SubmissionListItem):
    note: str | None = None
    first_submitted_at: datetime
    versions: list[SubmissionVersionOut]


class ReviewIn(BaseModel):
    result: str
    comment: str | None = None
    version_no: int | None = None


class SetEffectiveIn(BaseModel):
    version_no: int


class ReportingProgressOut(BaseModel):
    total_organizations: int
    submitted_count: int
    missing_count: int


class MissingOrganizationOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: uuid.UUID
    code: str
    name: str
