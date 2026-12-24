"""Authentication, staff user management and profile routes."""

from datetime import datetime
from typing import List

from fastapi import APIRouter, Depends, HTTPException, Request, status
from sqlalchemy.orm import Session, joinedload

from app.database import get_db
from app.models import Role, User
from app.schemas.schemas import (
    LoginRequest,
    PasswordChangeRequest,
    TokenResponse,
    UserCreateRequest,
    UserOut,
)
from app.security.auth import (
    create_access_token,
    get_current_user,
    hash_password,
    require_roles,
    verify_password,
)
from app.utils.audit import write_audit_log

router = APIRouter(prefix="/api/auth", tags=["Authentication"])


def _serialize_user(user: User) -> UserOut:
    return UserOut(
        id=user.id,
        full_name=user.full_name,
        email=user.email,
        phone=user.phone,
        role=user.role.name if user.role else "",
        restaurant_id=user.restaurant_id,
        restaurant_name=user.restaurant.name if user.restaurant else None,
        is_active=user.is_active,
        last_login_at=user.last_login_at,
    )


@router.post("/login", response_model=TokenResponse)
def login(payload: LoginRequest, request: Request, db: Session = Depends(get_db)):
    """Authenticate a staff member and issue a JWT token."""
    user = (
        db.query(User)
        .options(joinedload(User.role), joinedload(User.restaurant))
        .filter(User.email == payload.email.strip().lower())
        .first()
    )
    if not user or not verify_password(payload.password, user.password_hash):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid email or password.",
        )
    if not user.is_active:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Account is deactivated. Contact your administrator.",
        )

    user.last_login_at = datetime.utcnow()
    write_audit_log(
        db,
        action="auth.login",
        entity_type="user",
        entity_id=user.id,
        restaurant_id=user.restaurant_id,
        user=user,
        ip_address=request.client.host if request.client else None,
    )
    db.commit()

    token = create_access_token(
        user_id=user.id,
        role=user.role.name if user.role else "",
        restaurant_id=user.restaurant_id,
        email=user.email,
    )
    return TokenResponse(access_token=token, user=_serialize_user(user))


@router.get("/me", response_model=UserOut)
def get_me(current_user: User = Depends(get_current_user)):
    """Return the currently authenticated user profile."""
    return _serialize_user(current_user)


@router.post("/change-password")
def change_password(
    payload: PasswordChangeRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    if not verify_password(payload.current_password, current_user.password_hash):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Current password is incorrect.",
        )
    current_user.password_hash = hash_password(payload.new_password)
    write_audit_log(
        db,
        action="auth.password_changed",
        entity_type="user",
        entity_id=current_user.id,
        user=current_user,
    )
    db.commit()
    return {"message": "Password updated successfully."}


@router.get("/users", response_model=List[UserOut])
def list_users(
    current_user: User = Depends(require_roles("admin", "super_admin")),
    db: Session = Depends(get_db),
):
    query = db.query(User).options(joinedload(User.role), joinedload(User.restaurant))
    if current_user.role.name != "super_admin":
        query = query.filter(User.restaurant_id == current_user.restaurant_id)
    users = query.order_by(User.id.asc()).all()
    return [_serialize_user(u) for u in users]


@router.post("/users", response_model=UserOut, status_code=status.HTTP_201_CREATED)
def create_user(
    payload: UserCreateRequest,
    current_user: User = Depends(require_roles("admin", "super_admin")),
    db: Session = Depends(get_db),
):
    if payload.role_name == "super_admin" and current_user.role.name != "super_admin":
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Only a Super Admin can create Super Admin accounts.",
        )
    email = payload.email.strip().lower()
    if db.query(User).filter(User.email == email).first():
        raise HTTPException(status_code=409, detail="Email is already registered.")
    role = db.query(Role).filter(Role.name == payload.role_name).first()
    if not role:
        raise HTTPException(status_code=400, detail="Invalid role specified.")

    rest_id = (
        payload.restaurant_id
        if current_user.role.name == "super_admin"
        else current_user.restaurant_id
    )
    user = User(
        full_name=payload.full_name.strip(),
        email=email,
        password_hash=hash_password(payload.password),
        role_id=role.id,
        restaurant_id=None if payload.role_name == "super_admin" else (rest_id or 1),
        phone=payload.phone,
        is_active=True,
    )
    db.add(user)
    write_audit_log(
        db,
        action="user.created",
        entity_type="user",
        entity_id=email,
        user=current_user,
        details={"role": payload.role_name},
    )
    db.commit()
    loaded = (
        db.query(User)
        .options(joinedload(User.role), joinedload(User.restaurant))
        .filter(User.id == user.id)
        .first()
    )
    return _serialize_user(loaded)
