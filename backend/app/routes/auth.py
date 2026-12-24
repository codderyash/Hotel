"""Authentication, trusted-device management, staff users and profile routes."""

from datetime import datetime
import secrets
from typing import List, Optional

from fastapi import APIRouter, Depends, HTTPException, Request, status
from sqlalchemy.orm import Session, joinedload

from app.database import get_db
from app.models import Role, TrustedDevice, User
from app.schemas.schemas import (
    LoginRequest,
    PasswordChangeRequest,
    TokenResponse,
    TrustedDeviceOut,
    UserCreateRequest,
    UserOut,
)
from app.security.auth import (
    bearer_scheme,
    create_access_token,
    decode_access_token,
    get_current_user,
    hash_device_token,
    hash_password,
    require_roles,
    verify_password,
)
from app.utils.audit import write_audit_log
from fastapi.security import HTTPAuthorizationCredentials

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


def _infer_device_name(explicit: Optional[str], user_agent: str) -> str:
    if explicit and explicit.strip():
        return explicit.strip()[:120]
    ua = user_agent or ""
    if "SPAdminApp" in ua or "wv" in ua and "Android" in ua:
        return "SP Admin Android App"
    if "Android" in ua:
        return "Android Phone"
    if "iPhone" in ua:
        return "iPhone"
    if "iPad" in ua:
        return "iPad"
    if "Windows" in ua:
        return "Windows Laptop"
    if "Macintosh" in ua:
        return "Mac"
    return "Trusted Device"


@router.post("/login", response_model=TokenResponse)
def login(payload: LoginRequest, request: Request, db: Session = Depends(get_db)):
    """Authenticate a staff member and issue a persistent trusted-device JWT token."""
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

    ua = request.headers.get("user-agent", "")[:255]
    ip = request.client.host if request.client else None
    raw_tid = secrets.token_urlsafe(32)
    device = TrustedDevice(
        user_id=user.id,
        restaurant_id=user.restaurant_id,
        device_name=_infer_device_name(payload.device_name, ua),
        token_id_hash=hash_device_token(raw_tid),
        ip_address=ip,
        user_agent=ua,
        last_seen_at=datetime.utcnow(),
    )
    db.add(device)
    user.last_login_at = datetime.utcnow()
    db.flush()

    write_audit_log(
        db,
        action="auth.login",
        entity_type="user",
        entity_id=user.id,
        restaurant_id=user.restaurant_id,
        user=user,
        ip_address=ip,
        details={"remember_me": payload.remember_me, "device": device.device_name},
    )
    db.commit()

    # Remember Me keeps the session active for 10 years; otherwise 24 hours.
    expires_minutes = 5256000 if payload.remember_me else 1440
    token = create_access_token(
        user_id=user.id,
        role=user.role.name if user.role else "",
        restaurant_id=user.restaurant_id,
        email=user.email,
        expires_minutes=expires_minutes,
        token_id=raw_tid,
    )
    return TokenResponse(
        access_token=token,
        device_id=device.id,
        user=_serialize_user(user),
    )


@router.post("/refresh", response_model=TokenResponse)
def refresh_session(
    request: Request,
    credentials: Optional[HTTPAuthorizationCredentials] = Depends(bearer_scheme),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Renew an active trusted-device JWT cleanly without re-entering credentials."""
    tid = None
    device_id = None
    if credentials and credentials.credentials:
        payload = decode_access_token(credentials.credentials)
        tid = payload.get("tid")
    if tid:
        dev = (
            db.query(TrustedDevice)
            .filter(TrustedDevice.token_id_hash == hash_device_token(str(tid)))
            .first()
        )
        if dev and dev.revoked_at is None:
            dev.last_seen_at = datetime.utcnow()
            dev.ip_address = request.client.host if request.client else dev.ip_address
            device_id = dev.id
            db.commit()
    else:
        raw_tid = secrets.token_urlsafe(32)
        ua = request.headers.get("user-agent", "")[:255]
        dev = TrustedDevice(
            user_id=current_user.id,
            restaurant_id=current_user.restaurant_id,
            device_name=_infer_device_name(None, ua),
            token_id_hash=hash_device_token(raw_tid),
            ip_address=request.client.host if request.client else None,
            user_agent=ua,
            last_seen_at=datetime.utcnow(),
        )
        db.add(dev)
        db.commit()
        tid = raw_tid
        device_id = dev.id

    token = create_access_token(
        user_id=current_user.id,
        role=current_user.role.name if current_user.role else "",
        restaurant_id=current_user.restaurant_id,
        email=current_user.email,
        token_id=str(tid),
    )
    return TokenResponse(
        access_token=token,
        device_id=device_id,
        user=_serialize_user(current_user),
    )


@router.post("/logout")
def logout(
    credentials: Optional[HTTPAuthorizationCredentials] = Depends(bearer_scheme),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Revoke the current trusted-device session."""
    if credentials and credentials.credentials:
        try:
            payload = decode_access_token(credentials.credentials)
            tid = payload.get("tid")
            if tid:
                dev = (
                    db.query(TrustedDevice)
                    .filter(TrustedDevice.token_id_hash == hash_device_token(str(tid)))
                    .first()
                )
                if dev and dev.revoked_at is None:
                    dev.revoked_at = datetime.utcnow()
        except Exception:
            pass
    write_audit_log(
        db,
        action="auth.logout",
        entity_type="user",
        entity_id=current_user.id,
        user=current_user,
    )
    db.commit()
    return {"message": "Signed out and device session revoked."}


@router.get("/devices", response_model=List[TrustedDeviceOut])
def list_trusted_devices(
    credentials: Optional[HTTPAuthorizationCredentials] = Depends(bearer_scheme),
    current_user: User = Depends(require_roles("admin", "super_admin")),
    db: Session = Depends(get_db),
):
    """List active trusted devices so owners can revoke lost or unauthorized access."""
    current_hash = None
    if credentials and credentials.credentials:
        try:
            payload = decode_access_token(credentials.credentials)
            tid = payload.get("tid")
            if tid:
                current_hash = hash_device_token(str(tid))
        except Exception:
            pass

    query = (
        db.query(TrustedDevice)
        .options(joinedload(TrustedDevice.user).joinedload(User.role))
        .filter(TrustedDevice.revoked_at.is_(None))
    )
    if current_user.role.name != "super_admin":
        query = query.filter(TrustedDevice.restaurant_id == current_user.restaurant_id)
    devices = query.order_by(TrustedDevice.last_seen_at.desc()).all()
    return [
        TrustedDeviceOut(
            id=d.id,
            user_id=d.user_id,
            user_email=d.user.email if d.user else None,
            user_name=d.user.full_name if d.user else None,
            role=d.user.role.name if d.user and d.user.role else None,
            device_name=d.device_name,
            ip_address=d.ip_address,
            created_at=d.created_at,
            last_seen_at=d.last_seen_at,
            revoked_at=d.revoked_at,
            is_current=bool(current_hash and d.token_id_hash == current_hash),
        )
        for d in devices
    ]


@router.delete("/devices/{device_id}")
def revoke_trusted_device(
    device_id: int,
    current_user: User = Depends(require_roles("admin", "super_admin")),
    db: Session = Depends(get_db),
):
    """Immediately revoke a trusted device so its token stops working."""
    dev = db.query(TrustedDevice).filter(TrustedDevice.id == device_id).first()
    if not dev:
        raise HTTPException(status_code=404, detail="Device not found.")
    if (
        current_user.role.name != "super_admin"
        and dev.restaurant_id != current_user.restaurant_id
    ):
        raise HTTPException(status_code=403, detail="Access denied.")
    dev.revoked_at = datetime.utcnow()
    write_audit_log(
        db,
        action="auth.device_revoked",
        entity_type="trusted_device",
        entity_id=device_id,
        user=current_user,
        details={"device_name": dev.device_name, "target_user_id": dev.user_id},
    )
    db.commit()
    return {"message": f"Device '{dev.device_name}' revoked."}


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
