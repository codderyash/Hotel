"""Password hashing (bcrypt), JWT authentication and RBAC dependencies."""

from datetime import datetime, timedelta, timezone
import hashlib
from typing import Callable, Optional

import bcrypt
import jwt
from fastapi import Depends, HTTPException, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy.orm import Session, joinedload

from app.config import get_settings
from app.database import get_db
from app.models import TrustedDevice, User

settings = get_settings()
bearer_scheme = HTTPBearer(auto_error=False)


def hash_password(plain_password: str) -> str:
    """Hash a plaintext password securely using bcrypt."""
    salt = bcrypt.gensalt(rounds=12)
    return bcrypt.hashpw(plain_password.encode("utf-8"), salt).decode("utf-8")


def verify_password(plain_password: str, password_hash: str) -> bool:
    """Verify a plaintext password against a stored bcrypt hash."""
    try:
        return bcrypt.checkpw(
            plain_password.encode("utf-8"), password_hash.encode("utf-8")
        )
    except Exception:
        return False


def hash_device_token(raw_token_id: str) -> str:
    """Hash a high-entropy device token ID with SHA-256 before storing."""
    return hashlib.sha256(raw_token_id.encode("utf-8")).hexdigest()


def create_access_token(
    user_id: int,
    role: str,
    restaurant_id: Optional[int],
    email: str,
    expires_minutes: Optional[int] = None,
    token_id: Optional[str] = None,
) -> str:
    """Create a signed JWT token containing role, tenant scope & optional trusted device ID."""
    expire = datetime.now(timezone.utc) + timedelta(
        minutes=expires_minutes or settings.ACCESS_TOKEN_EXPIRE_MINUTES
    )
    payload = {
        "sub": str(user_id),
        "role": role,
        "restaurant_id": restaurant_id,
        "email": email,
        "exp": expire,
        "iat": datetime.now(timezone.utc),
    }
    if token_id:
        payload["tid"] = token_id
    return jwt.encode(
        payload, settings.JWT_SECRET_KEY, algorithm=settings.JWT_ALGORITHM
    )


def decode_access_token(token: str) -> dict:
    """Decode and validate a JWT access token."""
    try:
        return jwt.decode(
            token, settings.JWT_SECRET_KEY, algorithms=[settings.JWT_ALGORITHM]
        )
    except jwt.ExpiredSignatureError:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Session expired. Please sign in again.",
        )
    except jwt.InvalidTokenError:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid authentication token.",
        )


def get_current_user(
    credentials: Optional[HTTPAuthorizationCredentials] = Depends(bearer_scheme),
    db: Session = Depends(get_db),
) -> User:
    """Authenticate the current user from the Authorization Bearer header."""
    if not credentials or not credentials.credentials:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Authentication required.",
        )
    payload = decode_access_token(credentials.credentials)
    user_id_raw = payload.get("sub")
    if not user_id_raw or not str(user_id_raw).isdigit():
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid user identity in token.",
        )

    user = (
        db.query(User)
        .options(joinedload(User.role), joinedload(User.restaurant))
        .filter(User.id == int(user_id_raw))
        .first()
    )
    if not user or not user.is_active:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="User account not found or deactivated.",
        )

    tid = payload.get("tid")
    if tid:
        dev = (
            db.query(TrustedDevice)
            .filter(TrustedDevice.token_id_hash == hash_device_token(str(tid)))
            .first()
        )
        if not dev or dev.revoked_at is not None:
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="This device session was revoked. Please sign in again.",
            )
    return user


def get_optional_user(
    credentials: Optional[HTTPAuthorizationCredentials] = Depends(bearer_scheme),
    db: Session = Depends(get_db),
) -> Optional[User]:
    """Return authenticated user if Bearer token is valid, else None."""
    if not credentials or not credentials.credentials:
        return None
    try:
        return get_current_user(credentials=credentials, db=db)
    except HTTPException:
        return None


def require_roles(*allowed_roles: str) -> Callable:
    """FastAPI dependency enforcing role-based access control."""

    def _checker(current_user: User = Depends(get_current_user)) -> User:
        role_name = current_user.role.name if current_user.role else ""
        if role_name not in allowed_roles:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail=f"Access denied. Required role: {', '.join(allowed_roles)}.",
            )
        return current_user

    return _checker


def resolve_restaurant_scope(current_user: User, fallback_restaurant_id: int = 1) -> int:
    """Return the restaurant_id enforced for tenant isolation."""
    if current_user.restaurant_id:
        return current_user.restaurant_id
    return fallback_restaurant_id
