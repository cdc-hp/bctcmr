from fastapi import APIRouter, Depends, Response, status
from sqlalchemy import text
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.db.session import get_db

router = APIRouter(tags=["health"])
settings = get_settings()


@router.get("/health/ready")
def health_ready(response: Response, db: Session = Depends(get_db)) -> dict:
    checks = {"database": "ok", "storage": "ok"}

    try:
        db.execute(text("SELECT 1"))
    except Exception as exc:  # noqa: BLE001
        checks["database"] = f"error: {exc}"

    try:
        settings.STORAGE_ROOT.mkdir(parents=True, exist_ok=True)
        probe = settings.STORAGE_ROOT / ".health_probe"
        probe.write_text("ok")
        probe.unlink()
    except Exception as exc:  # noqa: BLE001
        checks["storage"] = f"error: {exc}"

    ready = all(value == "ok" for value in checks.values())
    if not ready:
        response.status_code = status.HTTP_503_SERVICE_UNAVAILABLE
    return {"status": "ready" if ready else "not_ready", **checks}
