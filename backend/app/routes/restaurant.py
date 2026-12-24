"""Restaurant profile, logo upload and multi-restaurant SaaS routes."""

from pathlib import Path
import secrets
from typing import List

from fastapi import APIRouter, Depends, File, HTTPException, UploadFile
from sqlalchemy import func
from sqlalchemy.orm import Session

from app.config import LOGO_UPLOADS_DIR
from app.database import get_db
from app.models import Order, Restaurant, RestaurantTable, Subscription, User
from app.schemas.schemas import (
    RestaurantCreateSaaSRequest,
    RestaurantOut,
    RestaurantUpdateRequest,
    SubscriptionOut,
    SubscriptionUpdateRequest,
)
from app.security.auth import require_roles, resolve_restaurant_scope
from app.utils.audit import write_audit_log

router = APIRouter(prefix="/api/restaurant", tags=["Restaurant"])

ALLOWED_IMAGE_EXTS = {".png", ".jpg", ".jpeg", ".webp", ".svg"}


@router.get("/public", response_model=RestaurantOut)
def get_public_restaurant(db: Session = Depends(get_db)):
    """Return active primary restaurant profile (used by customer/kitchen UI)."""
    restaurant = db.query(Restaurant).filter(Restaurant.is_active == True).first()  # noqa: E712
    if not restaurant:
        raise HTTPException(status_code=404, detail="No active restaurant configured.")
    return restaurant


@router.put("/settings", response_model=RestaurantOut)
def update_restaurant_settings(
    payload: RestaurantUpdateRequest,
    current_user: User = Depends(require_roles("admin", "super_admin")),
    db: Session = Depends(get_db),
):
    rest_id = resolve_restaurant_scope(current_user)
    restaurant = db.query(Restaurant).filter(Restaurant.id == rest_id).first()
    if not restaurant:
        raise HTTPException(status_code=404, detail="Restaurant not found.")

    update_data = payload.model_dump(exclude_unset=True)
    for key, value in update_data.items():
        setattr(restaurant, key, value)

    write_audit_log(
        db,
        action="restaurant.settings_updated",
        entity_type="restaurant",
        entity_id=restaurant.id,
        user=current_user,
        details={k: str(v) for k, v in update_data.items()},
    )
    db.commit()
    db.refresh(restaurant)
    return restaurant


@router.post("/logo", response_model=RestaurantOut)
async def upload_restaurant_logo(
    file: UploadFile = File(...),
    current_user: User = Depends(require_roles("admin", "super_admin")),
    db: Session = Depends(get_db),
):
    ext = Path(file.filename or "logo.png").suffix.lower()
    if ext not in ALLOWED_IMAGE_EXTS:
        raise HTTPException(status_code=400, detail="Unsupported image format.")
    content = await file.read()
    if len(content) > 5 * 1024 * 1024:
        raise HTTPException(status_code=400, detail="Logo file must be under 5 MB.")

    LOGO_UPLOADS_DIR.mkdir(parents=True, exist_ok=True)
    filename = f"logo_{secrets.token_hex(6)}{ext}"
    (LOGO_UPLOADS_DIR / filename).write_bytes(content)

    rest_id = resolve_restaurant_scope(current_user)
    restaurant = db.query(Restaurant).filter(Restaurant.id == rest_id).first()
    if not restaurant:
        raise HTTPException(status_code=404, detail="Restaurant not found.")
    restaurant.logo_url = f"/uploads/logos/{filename}"
    db.commit()
    db.refresh(restaurant)
    return restaurant


# ============================================================
# Super Admin Multi-Restaurant SaaS Endpoints (Phase 7 Foundation)
# ============================================================


@router.get("/saas/all")
def saas_list_restaurants(
    _current_user: User = Depends(require_roles("super_admin")),
    db: Session = Depends(get_db),
):
    restaurants = db.query(Restaurant).order_by(Restaurant.id.asc()).all()
    results = []
    for r in restaurants:
        sub = (
            db.query(Subscription)
            .filter(Subscription.restaurant_id == r.id)
            .order_by(Subscription.id.desc())
            .first()
        )
        table_count = (
            db.query(func.count(RestaurantTable.id))
            .filter(RestaurantTable.restaurant_id == r.id)
            .scalar()
            or 0
        )
        order_count = (
            db.query(func.count(Order.id))
            .filter(Order.restaurant_id == r.id)
            .scalar()
            or 0
        )
        revenue = (
            db.query(func.coalesce(func.sum(Order.total_amount), 0))
            .filter(Order.restaurant_id == r.id, Order.status != "cancelled")
            .scalar()
            or 0
        )
        results.append(
            {
                "restaurant": RestaurantOut.model_validate(r).model_dump(),
                "subscription": (
                    SubscriptionOut.model_validate(sub).model_dump() if sub else None
                ),
                "usage": {
                    "tables": table_count,
                    "orders": order_count,
                    "gross_revenue": float(revenue),
                },
            }
        )
    return results


@router.post("/saas/register", status_code=201)
def saas_register_restaurant(
    payload: RestaurantCreateSaaSRequest,
    current_user: User = Depends(require_roles("super_admin")),
    db: Session = Depends(get_db),
):
    if db.query(Restaurant).filter(Restaurant.slug == payload.slug).first():
        raise HTTPException(status_code=409, detail="Restaurant slug already exists.")
    rest = Restaurant(
        name=payload.name,
        slug=payload.slug,
        phone=payload.phone,
        email=payload.email,
        address=payload.address,
    )
    db.add(rest)
    db.flush()
    sub = Subscription(
        restaurant_id=rest.id,
        plan_name=payload.plan_name,
        status="active",
        monthly_price=payload.monthly_price,
        max_tables=payload.max_tables,
        max_menu_items=500,
        features_json={"qr_ordering": True, "kitchen_display": True, "billing": True},
    )
    db.add(sub)
    write_audit_log(
        db,
        action="saas.restaurant_registered",
        entity_type="restaurant",
        entity_id=rest.id,
        user=current_user,
        details={"slug": rest.slug, "plan": payload.plan_name},
    )
    db.commit()
    db.refresh(rest)
    return {"restaurant": RestaurantOut.model_validate(rest), "subscription": SubscriptionOut.model_validate(sub)}


@router.patch("/saas/{restaurant_id}/toggle-active", response_model=RestaurantOut)
def saas_toggle_restaurant(
    restaurant_id: int,
    current_user: User = Depends(require_roles("super_admin")),
    db: Session = Depends(get_db),
):
    rest = db.query(Restaurant).filter(Restaurant.id == restaurant_id).first()
    if not rest:
        raise HTTPException(status_code=404, detail="Restaurant not found.")
    rest.is_active = not rest.is_active
    write_audit_log(
        db,
        action="saas.restaurant_toggled",
        entity_type="restaurant",
        entity_id=rest.id,
        user=current_user,
        details={"is_active": rest.is_active},
    )
    db.commit()
    db.refresh(rest)
    return rest


@router.put("/saas/{restaurant_id}/subscription", response_model=SubscriptionOut)
def saas_update_subscription(
    restaurant_id: int,
    payload: SubscriptionUpdateRequest,
    current_user: User = Depends(require_roles("super_admin")),
    db: Session = Depends(get_db),
):
    sub = (
        db.query(Subscription)
        .filter(Subscription.restaurant_id == restaurant_id)
        .order_by(Subscription.id.desc())
        .first()
    )
    if not sub:
        raise HTTPException(status_code=404, detail="Subscription not found.")
    for k, v in payload.model_dump(exclude_unset=True).items():
        setattr(sub, k, v)
    write_audit_log(
        db,
        action="saas.subscription_updated",
        entity_type="subscription",
        entity_id=sub.id,
        user=current_user,
    )
    db.commit()
    db.refresh(sub)
    return sub
