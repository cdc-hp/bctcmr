from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.core.security import (
    InvalidTokenError,
    create_access_token,
    create_refresh_token,
    decode_token,
    verify_password,
)
from app.db.session import get_db
from app.models.user import User
from app.schemas.auth import AccessTokenOut, LoginIn, LogoutIn, RefreshIn, TokenOut

router = APIRouter(tags=["auth"])
settings = get_settings()

# MVP: refresh token revocation danh sách trong bộ nhớ (đủ cho 1 tiến trình).
# Triển khai thật với nhiều instance nên chuyển sang bảng DB hoặc Redis.
_revoked_refresh_tokens: set[str] = set()


@router.post("/auth/login", response_model=TokenOut)
def login(payload: LoginIn, db: Session = Depends(get_db)) -> TokenOut:
    user = db.query(User).filter_by(username=payload.username).one_or_none()
    if user is None or not user.is_active or not verify_password(payload.password, user.password_hash):
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Sai tên đăng nhập hoặc mật khẩu")

    return TokenOut(
        access_token=create_access_token(str(user.id)),
        refresh_token=create_refresh_token(str(user.id)),
        expires_in=settings.ACCESS_TOKEN_EXPIRE_MINUTES * 60,
    )


@router.post("/auth/refresh", response_model=AccessTokenOut)
def refresh(payload: RefreshIn) -> AccessTokenOut:
    if payload.refresh_token in _revoked_refresh_tokens:
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Refresh token đã bị thu hồi")
    try:
        user_id = decode_token(payload.refresh_token, expected_type="refresh")
    except InvalidTokenError as exc:
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Refresh token không hợp lệ") from exc

    return AccessTokenOut(
        access_token=create_access_token(user_id),
        expires_in=settings.ACCESS_TOKEN_EXPIRE_MINUTES * 60,
    )


@router.post("/auth/logout", status_code=status.HTTP_204_NO_CONTENT)
def logout(payload: LogoutIn) -> None:
    _revoked_refresh_tokens.add(payload.refresh_token)
