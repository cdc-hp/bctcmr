from fastapi import APIRouter, Depends, Request
from sqlalchemy.orm import Session

from app.api.deps import require_roles
from app.db.session import get_db
from app.models.enums import UserRole
from app.models.relay import RelayImportBatch
from app.models.user import User

router = APIRouter(prefix="/internal/relay", tags=["internal-relay"])
_VIEW_ROLES = (UserRole.SYSTEM_ADMIN, UserRole.REPORT_MANAGER)


@router.get("/status")
def relay_status(
    request: Request,
    db: Session = Depends(get_db),
    _user: User = Depends(require_roles(*_VIEW_ROLES)),
) -> dict:
    scheduler = getattr(request.app.state, "relay_sync_scheduler", None)
    recent_batches = (
        db.query(RelayImportBatch).order_by(RelayImportBatch.started_at.desc()).limit(10).all()
    )
    return {
        "last_run_at": scheduler.last_run_at.isoformat() if scheduler and scheduler.last_run_at else None,
        "last_result": (
            {
                "imported": scheduler.last_result.imported,
                "failed": scheduler.last_result.failed,
                "errors": scheduler.last_result.errors,
            }
            if scheduler and scheduler.last_result
            else None
        ),
        "recent_batches": [
            {
                "batch_id": batch.batch_id,
                "status": batch.status.value,
                "imported_count": batch.imported_count,
                "failed_count": batch.failed_count,
                "started_at": batch.started_at.isoformat(),
                "finished_at": batch.finished_at.isoformat() if batch.finished_at else None,
            }
            for batch in recent_batches
        ],
    }
