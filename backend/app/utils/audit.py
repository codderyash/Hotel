"""Audit logging helper."""

from typing import Any, Optional

from sqlalchemy.orm import Session

from app.models import AuditLog, User


def write_audit_log(
    db: Session,
    *,
    action: str,
    entity_type: str,
    entity_id: Optional[str | int] = None,
    restaurant_id: Optional[int] = None,
    user: Optional[User] = None,
    actor_role: Optional[str] = None,
    details: Optional[dict[str, Any]] = None,
    ip_address: Optional[str] = None,
) -> None:
    """Append an audit log record within the current transaction."""
    resolved_role = actor_role
    if user and user.role:
        resolved_role = user.role.name
    entry = AuditLog(
        restaurant_id=restaurant_id or (user.restaurant_id if user else None),
        user_id=user.id if user else None,
        actor_role=resolved_role or "system",
        action=action,
        entity_type=entity_type,
        entity_id=str(entity_id) if entity_id is not None else None,
        details_json=details,
        ip_address=ip_address,
    )
    db.add(entry)
