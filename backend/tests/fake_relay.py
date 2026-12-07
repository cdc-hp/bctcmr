"""Kho Drive giả, cùng hợp đồng với drive_relay/Code.gs. Dùng trong kiểm thử."""

import base64
import json
import threading
import time
import uuid
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer


class FakeDrive:
    def __init__(self, server_token="srv", public_token="pub"):
        self.server_token, self.public_token = server_token, public_token
        self.snapshot = None
        self.files: dict[str, bytes] = {}
        self.pending: dict[str, dict] = {}
        self.processed: dict[str, dict] = {}
        self.lock = threading.Lock()

    def handle(self, body: dict) -> dict:
        is_server = body.get("token") == self.server_token
        if not is_server and body.get("token") != self.public_token:
            return {"ok": False, "error": "Sai token"}
        a = body.get("action")
        with self.lock:
            if a == "ping":
                return {"ok": True, "role": "server" if is_server else "public"}
            if a == "pending_put":
                p = body.get("payload") or {}
                if not p.get("auth") or not p.get("period") or not p.get("template_id"):
                    return {"ok": False, "error": "Thiếu thông tin báo cáo"}
                pid = f"{int(time.time() * 1000)}_{uuid.uuid4().hex[:8]}"
                self.pending[pid] = p
                return {"ok": True, "id": pid}
            if not is_server:
                return {"ok": False, "error": "Token này chỉ được gửi báo cáo tạm"}
            if a == "snapshot_get":
                return {"ok": True, "data": self.snapshot}
            if a == "snapshot_put":
                self.snapshot = json.loads(json.dumps(body["data"]))
                return {"ok": True}
            if a == "file_put":
                self.files[body["name"]] = base64.b64decode(body["base64"])
                return {"ok": True}
            if a == "file_get":
                c = self.files.get(body["name"])
                return {"ok": True, "base64": base64.b64encode(c).decode() if c else None}
            if a == "pending_list":
                return {"ok": True, "items": [{"id": k, "payload": v} for k, v in sorted(self.pending.items())]}
            if a == "pending_ack":
                for it in body.get("items", []):
                    if it["id"] in self.pending:
                        self.processed[it["id"]] = {"payload": self.pending.pop(it["id"]), "result": it.get("result")}
                return {"ok": True}
        return {"ok": False, "error": "Action không hỗ trợ"}


class InProcessRelay:
    """Thay RelayClient bằng FakeDrive chạy trong cùng tiến trình."""

    def __init__(self, drive: FakeDrive):
        from app.services.relay import RelayClient, RelayError
        self.drive, self._err = drive, RelayError
        self._client = RelayClient("http://fake", drive.server_token)
        self._client.call = self.call  # type: ignore[method-assign]

    def call(self, action, **kw):
        res = self.drive.handle({"token": self.drive.server_token, "action": action, **json.loads(json.dumps(kw, default=str))})
        if not res.get("ok"):
            raise self._err(res.get("error"))
        return res

    @property
    def client(self):
        return self._client


def serve(drive: FakeDrive, port: int = 0) -> ThreadingHTTPServer:
    class H(BaseHTTPRequestHandler):
        def do_POST(self):
            n = int(self.headers.get("Content-Length", 0))
            res = drive.handle(json.loads(self.rfile.read(n) or b"{}"))
            data = json.dumps(res).encode()
            self.send_response(200)
            self.send_header("Content-Type", "application/json")
            self.send_header("Access-Control-Allow-Origin", "*")
            self.send_header("Content-Length", str(len(data)))
            self.end_headers()
            self.wfile.write(data)

        def log_message(self, *a):
            pass

    srv = ThreadingHTTPServer(("127.0.0.1", port), H)
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    return srv
