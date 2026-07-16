from contextlib import asynccontextmanager
from pathlib import Path

from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import HTMLResponse
from fastapi.staticfiles import StaticFiles
from fastapi.templating import Jinja2Templates
from slowapi import _rate_limit_exceeded_handler
from slowapi.errors import RateLimitExceeded
from slowapi.middleware import SlowAPIMiddleware

from app.api.v1 import (
    admin_catalog,
    admin_progress,
    admin_submissions,
    auth,
    health,
    internal_relay,
    submission,
)
from app.core.config import get_settings
from app.core.rate_limit import limiter
from app.db.session import SessionLocal
from app.services.relay_sync import RelaySyncScheduler

settings = get_settings()
BASE_DIR = Path(__file__).resolve().parent


@asynccontextmanager
async def lifespan(app: FastAPI):
    scheduler = RelaySyncScheduler(SessionLocal)
    app.state.relay_sync_scheduler = scheduler
    scheduler.start()
    yield
    await scheduler.stop()


app = FastAPI(title=settings.APP_NAME, lifespan=lifespan)

app.state.limiter = limiter
app.add_exception_handler(RateLimitExceeded, _rate_limit_exceeded_handler)
app.add_middleware(SlowAPIMiddleware)

app.add_middleware(
    CORSMiddleware,
    allow_origins=list(settings.CORS_ORIGINS),
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(health.router, prefix=settings.API_V1_PREFIX)
app.include_router(submission.router, prefix=settings.API_V1_PREFIX)
app.include_router(auth.router, prefix=settings.API_V1_PREFIX)
app.include_router(admin_submissions.router, prefix=settings.API_V1_PREFIX)
app.include_router(admin_catalog.router, prefix=settings.API_V1_PREFIX)
app.include_router(admin_progress.router, prefix=settings.API_V1_PREFIX)
app.include_router(internal_relay.router, prefix=settings.API_V1_PREFIX)

app.mount("/static/admin", StaticFiles(directory=BASE_DIR / "static" / "admin"), name="admin-static")
templates = Jinja2Templates(directory=BASE_DIR / "templates")


@app.get("/admin", response_class=HTMLResponse, include_in_schema=False)
@app.get("/admin/", response_class=HTMLResponse, include_in_schema=False)
def admin_login_page(request: Request) -> HTMLResponse:
    return templates.TemplateResponse(request, "login.html", {"api_prefix": settings.API_V1_PREFIX})


@app.get("/admin/dashboard", response_class=HTMLResponse, include_in_schema=False)
def admin_dashboard_page(request: Request) -> HTMLResponse:
    return templates.TemplateResponse(request, "dashboard.html", {"api_prefix": settings.API_V1_PREFIX})


@app.get("/admin/submissions/{submission_id}", response_class=HTMLResponse, include_in_schema=False)
def admin_submission_detail_page(request: Request, submission_id: str) -> HTMLResponse:
    return templates.TemplateResponse(
        request,
        "submission_detail.html",
        {"api_prefix": settings.API_V1_PREFIX, "submission_id": submission_id},
    )


@app.get("/admin/progress", response_class=HTMLResponse, include_in_schema=False)
def admin_progress_page(request: Request) -> HTMLResponse:
    return templates.TemplateResponse(request, "progress.html", {"api_prefix": settings.API_V1_PREFIX})
