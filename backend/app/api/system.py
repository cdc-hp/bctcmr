from fastapi import APIRouter, Depends, HTTPException

from ..config import settings
from ..models import User
from ..security import get_current_user, require_roles
from ..services import storage
from ..services.relay import RelayError, get_relay

router = APIRouter(tags=["Hệ thống"])


@router.get("/config")
def public_config():
    """Thông tin trình duyệt cần để gửi báo cáo tạm lên Drive khi máy chủ offline."""
    offline = bool(settings.relay_url and settings.relay_public_token)
    return {"storage_mode": settings.storage_mode, "offline_relay_url": settings.relay_url if offline else None,
            "offline_relay_token": settings.relay_public_token if offline else None}


@router.get("/system/status")
def system_status(_: User = Depends(get_current_user)):
    return storage.status.as_dict()


@router.post("/system/sync")
def sync_now(_: User = Depends(require_roles("admin"))):
    relay = get_relay()
    if not relay:
        raise HTTPException(400, "Chưa cấu hình kho Google Drive (RELAY_URL, RELAY_TOKEN)")
    try:
        relay.ping()
        imported = storage.sync_pending()
    except RelayError as exc:
        raise HTTPException(502, str(exc))
    pushed = storage.push_snapshot()
    return {"pending_processed": imported, "snapshot_pushed": pushed, **storage.status.as_dict()}
