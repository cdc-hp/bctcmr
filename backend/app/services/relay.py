"""Gọi Web App Apps Script (drive_relay/Code.gs) để đọc/ghi Google Drive."""

import base64
from typing import Any, Optional

import httpx

from ..config import settings


class RelayError(RuntimeError):
    pass


class RelayClient:
    def __init__(self, url: str, token: str, timeout: float = 30.0):
        self.url, self.token, self.timeout = url, token, timeout

    def call(self, action: str, **kwargs) -> dict[str, Any]:
        try:
            # Apps Script trả 302 sang googleusercontent; nhận text/plain để tránh preflight
            r = httpx.post(self.url, content=_json({"token": self.token, "action": action, **kwargs}),
                           headers={"Content-Type": "text/plain;charset=utf-8"},
                           follow_redirects=True, timeout=self.timeout)
            r.raise_for_status()
            data = r.json()
        except (httpx.HTTPError, ValueError) as exc:
            raise RelayError(f"Không kết nối được kho Google Drive: {exc}") from exc
        if not data.get("ok"):
            raise RelayError(data.get("error") or "Kho Google Drive báo lỗi")
        return data

    def ping(self) -> dict:
        return self.call("ping")

    def snapshot_get(self) -> Optional[dict]:
        return self.call("snapshot_get").get("data")

    def snapshot_put(self, data: dict) -> None:
        self.call("snapshot_put", data=data)

    def file_put(self, name: str, content: bytes, mime: str) -> None:
        self.call("file_put", name=name, base64=base64.b64encode(content).decode(), mime=mime)

    def file_get(self, name: str) -> Optional[bytes]:
        b64 = self.call("file_get", name=name).get("base64")
        return base64.b64decode(b64) if b64 else None

    def pending_list(self, limit: int = 50) -> list[dict]:
        return self.call("pending_list", limit=limit).get("items", [])

    def pending_ack(self, items: list[dict]) -> None:
        if items:
            self.call("pending_ack", items=items)


def _json(obj) -> bytes:
    import json
    return json.dumps(obj, ensure_ascii=False, default=str).encode()


_client: Optional[RelayClient] = None


def get_relay() -> Optional[RelayClient]:
    global _client
    if _client is not None:
        return _client
    if not settings.relay_enabled:
        return None
    if _client is None:
        _client = RelayClient(settings.relay_url, settings.relay_token, settings.relay_timeout)
    return _client


def set_relay(client: Optional[RelayClient]) -> None:
    """Dùng trong kiểm thử để thay bằng kho giả."""
    global _client
    _client = client
