from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from ..db import get_db
from ..models import Report, Unit, User
from ..schemas import UnitIn, UnitOut, UserIn, UserOut
from ..security import get_current_user, hash_password, require_roles

router = APIRouter(tags=["Danh mục"])
admin_only = require_roles("admin")


@router.get("/units", response_model=list[UnitOut])
def list_units(db: Session = Depends(get_db), _: User = Depends(get_current_user)):
    return db.scalars(select(Unit).order_by(Unit.level, Unit.name)).all()


@router.post("/units", response_model=UnitOut)
def create_unit(body: UnitIn, db: Session = Depends(get_db), _: User = Depends(admin_only)):
    if db.scalar(select(Unit).where(Unit.code == body.code)):
        raise HTTPException(400, "Mã đơn vị đã tồn tại")
    unit = Unit(**body.model_dump())
    db.add(unit)
    db.commit()
    return unit


@router.put("/units/{unit_id}", response_model=UnitOut)
def update_unit(unit_id: int, body: UnitIn, db: Session = Depends(get_db), _: User = Depends(admin_only)):
    unit = db.get(Unit, unit_id) or _404()
    if db.scalar(select(Unit).where(Unit.code == body.code, Unit.id != unit_id)):
        raise HTTPException(400, "Mã đơn vị đã tồn tại")
    for k, v in body.model_dump().items():
        setattr(unit, k, v)
    db.commit()
    return unit


@router.delete("/units/{unit_id}")
def delete_unit(unit_id: int, db: Session = Depends(get_db), _: User = Depends(admin_only)):
    unit = db.get(Unit, unit_id) or _404()
    used = db.scalar(select(func.count()).select_from(Report).where(Report.unit_id == unit_id)) or \
        db.scalar(select(func.count()).select_from(User).where(User.unit_id == unit_id))
    if used:
        unit.active = False
        db.commit()
        return {"ok": True, "deactivated": True}
    db.delete(unit)
    db.commit()
    return {"ok": True, "deactivated": False}


@router.get("/users", response_model=list[UserOut])
def list_users(db: Session = Depends(get_db), _: User = Depends(admin_only)):
    return db.scalars(select(User).order_by(User.role, User.username)).all()


def _check_user(body: UserIn, db: Session):
    if body.role == "tram" and not body.unit_id:
        raise HTTPException(400, "Tài khoản Trạm Y tế phải gắn với một Trạm")
    if body.unit_id and not db.get(Unit, body.unit_id):
        raise HTTPException(400, "Đơn vị không tồn tại")


@router.post("/users", response_model=UserOut)
def create_user(body: UserIn, db: Session = Depends(get_db), _: User = Depends(admin_only)):
    _check_user(body, db)
    username = body.username.strip().lower()
    if db.scalar(select(User).where(User.username == username)):
        raise HTTPException(400, "Tên đăng nhập đã tồn tại")
    if not body.password or len(body.password) < 6:
        raise HTTPException(400, "Mật khẩu cần ít nhất 6 ký tự")
    user = User(username=username, full_name=body.full_name, role=body.role, unit_id=body.unit_id,
                active=body.active, password_hash=hash_password(body.password))
    db.add(user)
    db.commit()
    return user


@router.put("/users/{user_id}", response_model=UserOut)
def update_user(user_id: int, body: UserIn, db: Session = Depends(get_db), me: User = Depends(admin_only)):
    user = db.get(User, user_id) or _404()
    _check_user(body, db)
    if user.id == me.id and (body.role != "admin" or not body.active):
        raise HTTPException(400, "Không thể tự hạ quyền hoặc khoá chính mình")
    user.full_name, user.role, user.unit_id, user.active = body.full_name, body.role, body.unit_id, body.active
    if body.password:
        if len(body.password) < 6:
            raise HTTPException(400, "Mật khẩu cần ít nhất 6 ký tự")
        user.password_hash = hash_password(body.password)
    db.commit()
    return user


def _404():
    raise HTTPException(404, "Không tìm thấy")
