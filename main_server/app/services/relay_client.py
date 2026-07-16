"""Client gọi ra máy chủ phụ (Google Apps Script Web App hoặc relay test double).

GAS Web App chỉ có doGet/doPost, dispatch qua query string `?action=...` — xem
docs/05-api-contract.md mục 5.2. Toàn bộ endpoint nội bộ yêu cầu `token` trùng
RELAY_TOKEN, gửi trong JSON body (không dùng header) vì GAS không đảm bảo
forward header tuỳ ý một cách nhất quán.

Quan trọng: Apps Script Web App luôn trả HTTP 200 ở tầng transport dù nghiệp
vụ lỗi (mã lỗi thật nằm trong JSON body, xem backup_server_gas/Router.gs và
README.md của thư mục đó) — trong khi `relay_double` (test double FastAPI
dùng cho pytest) trả đúng HTTP status thật. `_check_response` xử lý được cả
2 trường hợp để relay_client hoạt động đúng với cả GAS thật lẫn test double.
"""

from __future__ import annotations

from typing import Any

import httpx

from app.core.config import get_settings

settings = get_settings()


class RelayError(Exception):
    pass


def _check_response(resp: httpx.Response) -> dict[str, Any]:
    resp.raise_for_status()
    data = resp.json()
    if isinstance(data, dict) and data.get("error"):
        raise RelayError(str(data["error"]))
    return data


class RelayClient:
    def __init__(self, client: httpx.AsyncClient | None = None) -> None:
        self._owns_client = client is None
        self._client = client or httpx.AsyncClient(base_url=settings.RELAY_BASE_URL, timeout=15.0)

    async def aclose(self) -> None:
        if self._owns_client:
            await self._client.aclose()

    async def health(self) -> dict[str, Any]:
        resp = await self._client.get("", params={"action": "health"})
        return _check_response(resp)

    async def list_pending(self) -> list[dict[str, Any]]:
        resp = await self._client.get("", params={"action": "pending", "token": settings.RELAY_TOKEN})
        return _check_response(resp)["items"]

    async def lock_batch(self, relay_ids: list[str], batch_id: str) -> dict[str, Any]:
        resp = await self._client.post(
            "",
            params={"action": "lock-batch"},
            json={"token": settings.RELAY_TOKEN, "relay_ids": relay_ids, "batch_id": batch_id},
        )
        return _check_response(resp)

    async def download(self, relay_id: str) -> dict[str, Any]:
        resp = await self._client.get(
            "", params={"action": "download", "relay_id": relay_id, "token": settings.RELAY_TOKEN}
        )
        return _check_response(resp)

    async def ack(self, relay_id: str, main_checksum: str) -> dict[str, Any]:
        resp = await self._client.post(
            "",
            params={"action": "ack"},
            json={"token": settings.RELAY_TOKEN, "relay_id": relay_id, "main_checksum": main_checksum},
        )
        return _check_response(resp)

    async def release(self, relay_id: str) -> dict[str, Any]:
        resp = await self._client.post(
            "", params={"action": "release"}, json={"token": settings.RELAY_TOKEN, "relay_id": relay_id}
        )
        return _check_response(resp)

    async def mark_failed(self, relay_id: str, error: str) -> dict[str, Any]:
        resp = await self._client.post(
            "",
            params={"action": "mark-failed"},
            json={"token": settings.RELAY_TOKEN, "relay_id": relay_id, "error": error},
        )
        return _check_response(resp)
