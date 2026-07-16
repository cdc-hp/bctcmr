import enum


class UserRole(str, enum.Enum):
    SYSTEM_ADMIN = "SYSTEM_ADMIN"
    REPORT_MANAGER = "REPORT_MANAGER"
    VIEWER = "VIEWER"


class PeriodType(str, enum.Enum):
    MONTH = "MONTH"
    QUARTER = "QUARTER"
    YEAR = "YEAR"


class SubmissionSource(str, enum.Enum):
    MAIN_SERVER = "MAIN_SERVER"
    BACKUP_SERVER = "BACKUP_SERVER"


class BusinessStatus(str, enum.Enum):
    RECEIVED = "RECEIVED"
    PENDING_REVIEW = "PENDING_REVIEW"
    VALID = "VALID"
    INVALID = "INVALID"
    RESUBMISSION_REQUIRED = "RESUBMISSION_REQUIRED"
    REPLACED = "REPLACED"
    APPROVED = "APPROVED"
    ARCHIVED = "ARCHIVED"


class ReviewResult(str, enum.Enum):
    VALID = "VALID"
    INVALID = "INVALID"
    RESUBMISSION_REQUIRED = "RESUBMISSION_REQUIRED"
    APPROVED = "APPROVED"


class BatchStatus(str, enum.Enum):
    RUNNING = "RUNNING"
    COMPLETED = "COMPLETED"
    FAILED = "FAILED"
