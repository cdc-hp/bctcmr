"""Seed dữ liệu mẫu cho môi trường dev/test — chạy: python -m app.seed"""

import uuid
from datetime import date

from app.core.security import hash_password
from app.db.session import SessionLocal
from app.models.enums import PeriodType, UserRole
from app.models.organization import Organization
from app.models.period import ReportingPeriod
from app.models.template import ReportTemplate, ReportTemplateVersion
from app.models.user import User


def run() -> None:
    db = SessionLocal()
    try:
        if not db.query(Organization).first():
            db.add_all(
                [
                    Organization(id=uuid.uuid4(), code="TYT-001", name="Trạm Y tế xã A"),
                    Organization(id=uuid.uuid4(), code="TYT-002", name="Trạm Y tế xã B"),
                    Organization(id=uuid.uuid4(), code="TYT-003", name="Trạm Y tế phường C"),
                ]
            )

        if not db.query(ReportTemplate).first():
            template = ReportTemplate(id=uuid.uuid4(), code="TCMR-01", name="Báo cáo tiêm chủng mở rộng hàng tháng")
            db.add(template)
            db.flush()
            db.add(
                ReportTemplateVersion(
                    id=uuid.uuid4(),
                    template_id=template.id,
                    version_no=1,
                    effective_from=date(2026, 1, 1),
                    required_sheet_names=["BaoCao"],
                    max_file_size_bytes=10 * 1024 * 1024,
                )
            )

        if not db.query(ReportingPeriod).first():
            db.add_all(
                [
                    ReportingPeriod(
                        id=uuid.uuid4(),
                        code="2026-06",
                        name="Tháng 6/2026",
                        period_type=PeriodType.MONTH,
                        year=2026,
                        start_date=date(2026, 6, 1),
                        end_date=date(2026, 6, 30),
                    ),
                    ReportingPeriod(
                        id=uuid.uuid4(),
                        code="2026-07",
                        name="Tháng 7/2026",
                        period_type=PeriodType.MONTH,
                        year=2026,
                        start_date=date(2026, 7, 1),
                        end_date=date(2026, 7, 31),
                    ),
                ]
            )

        if not db.query(User).filter_by(username="admin").first():
            db.add(
                User(
                    id=uuid.uuid4(),
                    username="admin",
                    email="admin@example.vn",
                    password_hash=hash_password("ChangeMe123!"),
                    full_name="Quản trị hệ thống",
                    role=UserRole.SYSTEM_ADMIN,
                )
            )

        db.commit()
        print("Seed dữ liệu mẫu hoàn tất.")
    finally:
        db.close()


if __name__ == "__main__":
    run()
