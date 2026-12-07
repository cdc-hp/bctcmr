from contextlib import asynccontextmanager

from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles

import logging

from .api import admin, aggregate, auth, reports, system, templates
from .config import settings
from .db import Base, SessionLocal, engine
from .seed import seed
from .services import storage
from .services.relay import RelayError, get_relay


@asynccontextmanager
async def lifespan(_: FastAPI):
    Base.metadata.create_all(engine)
    if settings.storage_mode == "drive":
        try:
            storage.load_from_drive()
        except (RelayError, Exception) as exc:  # noqa: BLE001
            # Không đọc được Drive thì không chạy tiếp, tránh ghi đè dữ liệu thật bằng dữ liệu mẫu
            raise RuntimeError(f"Không tải được dữ liệu từ Google Drive: {exc}") from exc
    with SessionLocal() as db:
        seed(db, settings.seed_demo)
    worker = None
    if settings.storage_mode == "drive" or get_relay():
        worker = storage.BackgroundSync()
        worker.start()
    yield
    if worker:
        worker.stop()


app = FastAPI(title="Hệ thống báo cáo Tiêm chủng mở rộng", version="1.0.0", lifespan=lifespan,
              docs_url="/api/docs", openapi_url="/api/openapi.json")
app.add_middleware(CORSMiddleware, allow_origins=[o.strip() for o in settings.cors_origins.split(",") if o.strip()], allow_credentials=True,
                   allow_methods=["*"], allow_headers=["*"])

logging.basicConfig(level=logging.INFO)

for r in (auth.router, admin.router, templates.router, reports.router, aggregate.router, system.router):
    app.include_router(r, prefix="/api")


@app.get("/api/health")
def health():
    return {"ok": True}


dist = settings.frontend_dist
if dist.exists():
    app.mount("/assets", StaticFiles(directory=dist / "assets"), name="assets")

    @app.get("/{path:path}", include_in_schema=False)
    def spa(path: str):
        if path.startswith("api/"):
            raise HTTPException(404)
        file = dist / path
        if path and file.is_file() and dist in file.resolve().parents:
            return FileResponse(file)
        return FileResponse(dist / "index.html")
