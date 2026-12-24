"""Analytics dashboard endpoint."""

from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from app.database import get_db
from app.models import User
from app.security.auth import require_roles, resolve_restaurant_scope
from app.services.analytics_service import get_dashboard_overview

router = APIRouter(prefix="/api/analytics", tags=["Analytics"])


@router.get("/overview")
def dashboard_overview(
    current_user: User = Depends(require_roles("admin", "super_admin")),
    db: Session = Depends(get_db),
):
    rest_id = resolve_restaurant_scope(current_user)
    return get_dashboard_overview(db, rest_id)
