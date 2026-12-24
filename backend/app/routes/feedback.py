"""Customer dining feedback endpoints."""

from typing import List

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session

from app.database import get_db
from app.models import Feedback, Restaurant, RestaurantTable, User
from app.schemas.schemas import FeedbackCreate, FeedbackOut
from app.security.auth import require_roles, resolve_restaurant_scope

router = APIRouter(prefix="/api/feedback", tags=["Feedback"])


@router.post("", response_model=FeedbackOut, status_code=201)
def submit_feedback(payload: FeedbackCreate, db: Session = Depends(get_db)):
    restaurant = db.query(Restaurant).filter(Restaurant.is_active == True).first()  # noqa: E712
    if not restaurant:
        raise HTTPException(status_code=404, detail="Restaurant not found.")

    table_id = None
    if payload.table_number:
        tbl = (
            db.query(RestaurantTable)
            .filter(
                RestaurantTable.restaurant_id == restaurant.id,
                RestaurantTable.table_number == payload.table_number,
            )
            .first()
        )
        table_id = tbl.id if tbl else None

    fb = Feedback(
        restaurant_id=restaurant.id,
        table_id=table_id,
        order_id=payload.order_id,
        rating=payload.rating,
        food_rating=payload.food_rating,
        service_rating=payload.service_rating,
        comment=payload.comment.strip() if payload.comment else None,
    )
    db.add(fb)
    db.commit()
    db.refresh(fb)
    return fb


@router.get("", response_model=List[FeedbackOut])
def list_feedback(
    current_user: User = Depends(require_roles("admin", "super_admin")),
    db: Session = Depends(get_db),
):
    rest_id = resolve_restaurant_scope(current_user)
    return (
        db.query(Feedback)
        .filter(Feedback.restaurant_id == rest_id)
        .order_by(Feedback.created_at.desc())
        .limit(100)
        .all()
    )
