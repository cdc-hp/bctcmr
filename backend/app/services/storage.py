"""Hai kênh lưu trữ.

- STORAGE_MODE=drive: dữ liệu chính nằm trên Google Drive (tcmr_snapshot.json). Máy chủ dùng SQLite làm
  bộ đệm: khởi động thì tải ảnh chụp về, mỗi lần ghi thì đẩy ảnh chụp mới lên (gộp các lần ghi sát nhau).
- STORAGE_MODE=postgres: PostgreSQL là kho chính, định kỳ sao lưu ảnh chụp lên Drive.
- Cả hai chế độ: nếu có RELAY_URL, định kỳ kéo các báo cáo Trạm đã gửi tạm lên Drive (khi máy chủ offline)
  về CSDL, kiểm tra chữ ký đăng nhập rồi mới nhập.
"""

import logging
import threading
import time
from collections import deque
from datetime import date, datetime, timedelta, timezone
from typing import Any, Optional

import jwt
from sqlalchemy import DateTime, delete, event, insert, select, text
from sqlalchemy.orm import Session

from ..config import settings
from ..db import Base, SessionLocal
from ..models import Report, Template, User
from .relay import RelayError, get_relay

log = logging.getLogger("tcmr.storage")
SNAPSHOT_VERSION = 1
OFFLINE_TOKEN_GRACE = timedelta(days=7)


# ---------- Ảnh chụp dữ liệu ----------

def _encode(v: Any) -> Any:
    if isinstance(v, datetime):
        return (v if v.tzinfo else v.replace(tzinfo=timezone.utc)).astimezone(timezone.utc).isoformat()
    if isinstance(v, date):
        return v.isoformat()
    return v


def export_snapshot(db: Session) -> dict[str, Any]:
    tables = {}
    for table in Base.metadata.sorted_tables:
        rows = db.execute(table.select()).mappings().all()
        tables[table.name] = [{k: _encode(v) for k, v in r.items()} for r in rows]
    return {"version": SNAPSHOT_VERSION, "exported_at": datetime.now(timezone.utc).isoformat(), "tables": tables}


def import_snapshot(db: Session, data: dict[str, Any]) -> int:
    """Thay toàn bộ dữ liệu trong CSDL bằng ảnh chụp. Trả về số dòng đã nạp."""
    tables = data.get("tables") or {}
    for table in reversed(Base.metadata.sorted_tables):
        db.execute(delete(table))
    count = 0
    for table in Base.metadata.sorted_tables:
        rows = tables.get(table.name) or []
        dt_cols = {c.name for c in table.columns if isinstance(c.type, DateTime)}
        cols = {c.name for c in table.columns}
        clean = []
        for r in rows:
            row = {k: v for k, v in r.items() if k in cols}
            for k in dt_cols & row.keys():
                if isinstance(row[k], str):
                    row[k] = datetime.fromisoformat(row[k])
            clean.append(row)
        if clean:
            db.execute(insert(table), clean)
            count += len(clean)
    if db.bind.dialect.name == "postgresql":
        for table in Base.metadata.sorted_tables:
            if "id" in table.columns:
                db.execute(text(f"SELECT setval(pg_get_serial_sequence('{table.name}', 'id'), "
                                f"COALESCE((SELECT MAX(id) FROM {table.name}), 0) + 1, false)"))
    db.commit()
    return count


# ---------- File đính kèm ----------

def save_file(name: str, content: bytes, mime: str) -> None:
    settings.upload_dir.mkdir(parents=True, exist_ok=True)
    (settings.upload_dir / name).write_bytes(content)
    relay = get_relay()
    if settings.storage_mode == "drive" and relay:
        try:
            relay.file_put(name, content, mime)
        except RelayError as exc:
            status.error(f"Chưa lưu được file {name} lên Drive: {exc}")


def load_file(name: str) -> Optional[bytes]:
    path = settings.upload_dir / name
    if path.exists():
        return path.read_bytes()
    relay = get_relay()
    if relay:
        try:
            content = relay.file_get(name)
        except RelayError:
            return None
        if content:
            settings.upload_dir.mkdir(parents=True, exist_ok=True)
            path.write_bytes(content)
        return content
    return None


# ---------- Nhập báo cáo gửi tạm khi máy chủ offline ----------

def import_pending_item(db: Session, payload: dict[str, Any]) -> tuple[str, str]:
    """Trả về (kết quả, thông điệp). Kết quả: imported | conflict | rejected."""
    from ..api.reports import ReportError, upsert_report

    try:
        claims = jwt.decode(payload.get("auth") or "", settings.secret_key, algorithms=["HS256"],
                            options={"verify_exp": False})
    except jwt.PyJWTError:
        return "rejected", "Chữ ký đăng nhập không hợp lệ"
    if datetime.fromtimestamp(claims.get("exp", 0), timezone.utc) < datetime.now(timezone.utc) - OFFLINE_TOKEN_GRACE:
        return "rejected", "Phiên đăng nhập đã hết hạn quá lâu"
    user = db.get(User, int(claims.get("sub", 0)))
    if not user or not user.active:
        return "rejected", "Tài khoản không còn hoạt động"
    template = db.get(Template, payload.get("template_id") or 0)
    if not template and payload.get("template_code"):
        template = db.scalar(select(Template).where(Template.code == payload["template_code"]))
    if not template:
        return "rejected", "Không tìm thấy mẫu báo cáo"
    unit_id = user.unit_id if user.role == "tram" else payload.get("unit_id")
    period = str(payload.get("period") or "")

    existing = db.scalar(select(Report).where(Report.template_id == template.id, Report.unit_id == unit_id,
                                              Report.period == period))
    client_time = _parse_time(payload.get("client_time"))
    if existing and existing.status == "approved":
        return "conflict", "Báo cáo trên máy chủ đã được duyệt, không ghi đè"
    if existing and client_time and existing.updated_at and _aware(existing.updated_at) > client_time:
        return "conflict", "Máy chủ có bản mới hơn bản gửi tạm"
    note = payload.get("note") or ""
    stamp = f"[Gửi qua kênh dự phòng Google Drive lúc {(client_time or datetime.now(timezone.utc)).astimezone(timezone(timedelta(hours=7))):%H:%M %d/%m/%Y}]"
    try:
        # bản gửi tạm được xử lý như thao tác của chính người gửi lúc đó
        role = user.role
        if existing and role == "tram" and existing.status == "submitted":
            role = "cdc"  # Trạm nộp lại bản offline sau khi đã nộp online: cho phép ghi đè bản chưa duyệt
        upsert_report(db, template, unit_id, period, payload.get("values") or {}, f"{note}\n{stamp}".strip(),
                      bool(payload.get("submit")), role)
        db.commit()
    except ReportError as exc:
        db.rollback()
        detail = exc.detail if isinstance(exc.detail, str) else exc.detail.get("message", "Không hợp lệ")
        return "rejected", detail
    return "imported", "Đã nhập vào hệ thống"


def _parse_time(v: Any) -> Optional[datetime]:
    try:
        return _aware(datetime.fromisoformat(str(v).replace("Z", "+00:00"))) if v else None
    except ValueError:
        return None


def _aware(d: datetime) -> datetime:
    return d if d.tzinfo else d.replace(tzinfo=timezone.utc)


def sync_pending() -> int:
    relay = get_relay()
    if not relay:
        return 0
    items = relay.pending_list()
    acks = []
    with SessionLocal() as db:
        for it in items:
            if not it.get("payload"):
                acks.append({"id": it["id"], "result": "rejected", "message": "File hỏng"})
                continue
            result, message = import_pending_item(db, it["payload"])
            acks.append({"id": it["id"], "result": result, "message": message})
            status.event(f"Báo cáo gửi tạm {it['id']}: {message}", result)
    relay.pending_ack(acks)
    return len(acks)


# ---------- Trạng thái & tiến trình nền ----------

class Status:
    def __init__(self):
        self.lock = threading.Lock()
        self.dirty = False
        self.changed_at = 0.0
        self.last_snapshot: Optional[str] = None
        self.last_pending_sync: Optional[str] = None
        self.last_error: Optional[str] = None
        self.events: deque = deque(maxlen=30)
        self.loaded_from_drive = False

    def mark_dirty(self):
        with self.lock:
            self.dirty = True
            self.changed_at = time.monotonic()

    def error(self, msg: str):
        log.warning(msg)
        self.last_error = msg
        self.event(msg, "error")

    def event(self, msg: str, kind: str = "info"):
        self.events.appendleft({"at": datetime.now(timezone.utc).isoformat(), "kind": kind, "message": msg})

    def as_dict(self) -> dict:
        return {"storage_mode": settings.storage_mode, "relay_enabled": get_relay() is not None,
                "pending_changes": self.dirty, "last_snapshot": self.last_snapshot,
                "last_pending_sync": self.last_pending_sync, "last_error": self.last_error,
                "loaded_from_drive": self.loaded_from_drive, "events": list(self.events)[:10]}


status = Status()


@event.listens_for(Session, "after_flush")
def _after_flush(session, _ctx):
    if session.new or session.dirty or session.deleted:
        session.info["tcmr_changed"] = True


@event.listens_for(Session, "after_commit")
def _after_commit(session):
    if session.info.pop("tcmr_changed", False) and settings.storage_mode == "drive":
        status.mark_dirty()


def push_snapshot() -> bool:
    relay = get_relay()
    if not relay:
        return False
    with status.lock:
        status.dirty = False
    try:
        with SessionLocal() as db:
            relay.snapshot_put(export_snapshot(db))
    except Exception as exc:  # noqa: BLE001
        status.mark_dirty()
        status.error(f"Chưa đẩy được dữ liệu lên Drive: {exc}")
        return False
    status.last_snapshot = datetime.now(timezone.utc).isoformat()
    status.last_error = None
    return True


def load_from_drive() -> bool:
    """Chế độ drive: thay dữ liệu cục bộ bằng ảnh chụp trên Drive (nếu có)."""
    relay = get_relay()
    if not relay:
        status.error("STORAGE_MODE=drive nhưng chưa cấu hình RELAY_URL/RELAY_TOKEN: dữ liệu chỉ nằm trên máy này")
        return False
    data = relay.snapshot_get()
    if not data:
        status.event("Drive chưa có dữ liệu, sẽ tạo mới")
        return False
    with SessionLocal() as db:
        n = import_snapshot(db, data)
    status.loaded_from_drive = True
    status.event(f"Đã tải {n} dòng dữ liệu từ Google Drive")
    return True


class BackgroundSync(threading.Thread):
    def __init__(self):
        super().__init__(daemon=True, name="tcmr-sync")
        self.stop_event = threading.Event()
        self.next_pending = time.monotonic() + 5
        self.next_backup = time.monotonic() + 60

    def run(self):
        backoff = 0.0
        while not self.stop_event.wait(1.0):
            now = time.monotonic()
            try:
                if (settings.storage_mode == "drive" and status.dirty and now >= backoff
                        and now - status.changed_at >= settings.snapshot_debounce_seconds):
                    if not push_snapshot():
                        backoff = now + 30
                if now >= self.next_pending:
                    self.next_pending = now + settings.pending_sync_seconds
                    sync_pending()
                    status.last_pending_sync = datetime.now(timezone.utc).isoformat()
                if settings.storage_mode == "postgres" and settings.backup_minutes and now >= self.next_backup:
                    self.next_backup = now + settings.backup_minutes * 60
                    if push_snapshot():
                        status.event("Đã sao lưu dữ liệu PostgreSQL lên Google Drive")
            except Exception as exc:  # noqa: BLE001
                status.error(f"Đồng bộ Drive lỗi: {exc}")

    def stop(self):
        self.stop_event.set()
        if settings.storage_mode == "drive" and status.dirty:
            push_snapshot()
