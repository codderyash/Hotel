"""Customer Call Waiter / Request Bill / Assistance endpoints."""

from datetime import datetime
from typing import List, Optional

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy.orm import Session, joinedload

from app.database import get_db
from app.models import Restaurant, RestaurantTable, TableSession, User, WaiterRequest
from app.schemas.schemas import (
    WaiterRequestCreate,
    WaiterRequestOut,
    WaiterRequestStatusUpdate,
)
from app.security.auth import require_roles, resolve_restaurant_scope
from app.services.order_service import get_or_create_active_session
from app.ws_manager import ws_manager

router = APIRouter(prefix="/api/requests", tags=["Waiter Requests"])


def _serialize(req: WaiterRequest) -> WaiterRequestOut:
    return WaiterRequestOut(
        id=req.id,
        table_id=req.table_id,
        table_number=req.table.table_number if req.table else 0,
        table_display_name=req.table.display_name if req.table else "Unknown",
        table_session_id=req.table_session_id,
        request_type=req.request_type,
        note=req.note,
        status=req.status,
        created_at=req.created_at,
        resolved_at=req.resolved_at,
    )


@router.post("", response_model=WaiterRequestOut, status_code=201)
async def create_waiter_request(
    payload: WaiterRequestCreate, db: Session = Depends(get_db)
):
    """Customer triggers Call Waiter, Request Bill, Water or Assistance."""
    restaurant = db.query(Restaurant).filter(Restaurant.is_active == True).first()  # noqa: E712
    if not restaurant:
        raise HTTPException(status_code=404, detail="Restaurant not found.")

    table = (
        db.query(RestaurantTable)
        .filter(
            RestaurantTable.restaurant_id == restaurant.id,
            RestaurantTable.table_number == payload.table_number,
        )
        .first()
    )
    if not table:
        raise HTTPException(status_code=404, detail="Table not found.")

    if (
        payload.table_token
        and payload.table_token != table.qr_token
        and not restaurant.allow_legacy_table_url
    ):
        raise HTTPException(status_code=403, detail="Invalid table QR token.")

    session = None
    if payload.session_token:
        session = (
            db.query(TableSession)
            .filter(
                TableSession.session_token == payload.session_token,
                TableSession.table_id == table.id,
            )
            .first()
        )
    if not session:
        session = get_or_create_active_session(db, table)
        db.flush()

    req = WaiterRequest(
        restaurant_id=restaurant.id,
        table_id=table.id,
        table_session_id=session.id,
        request_type=payload.request_type,
        note=payload.note.strip() if payload.note else None,
        status="pending",
    )
    db.add(req)
    db.commit()
    loaded = (
        db.query(WaiterRequest)
        .options(joinedload(WaiterRequest.table))
        .filter(WaiterRequest.id == req.id)
        .first()
    )
    out = _serialize(loaded)
    await ws_manager.broadcast_event(
        "waiter_request_created",
        out.model_dump(mode="json"),
        admin=True,
        kitchen=True,
    )
    return out


@router.get("", response_model=List[WaiterRequestOut])
def list_waiter_requests(
    status_filter: Optional[str] = Query(default=None, alias="status"),
    current_user: User = Depends(require_roles("admin", "kitchen", "staff", "super_admin")),
    db: Session = Depends(get_db),
):
    rest_id = resolve_restaurant_scope(current_user)
    query = (
        db.query(WaiterRequest)
        .options(joinedload(WaiterRequest.table))
        .filter(WaiterRequest.restaurant_id == rest_id)
    )
    if status_filter and status_filter != "all":
        query = query.filter(WaiterRequest.status == status_filter)
    reqs = query.order_by(WaiterRequest.created_at.desc()).limit(100).all()
    return [_serialize(r) for r in reqs]


@router.patch("/{request_id}/status", response_model=WaiterRequestOut)
async def update_waiter_request_status(
    request_id: int,
    payload: WaiterRequestStatusUpdate,
    current_user: User = Depends(require_roles("admin", "kitchen", "staff", "super_admin")),
    db: Session = Depends(get_db),
):
    rest_id = resolve_restaurant_scope(current_user)
    req = (
        db.query(WaiterRequest)
        .options(joinedload(WaiterRequest.table))
        .filter(WaiterRequest.id == request_id, WaiterRequest.restaurant_id == rest_id)
        .first()
    )
    if not req:
        raise HTTPException(status_code=404, detail="Request not found.")
    req.status = payload.status
    req.handled_by_user_id = current_user.id
    if payload.status == "resolved":
        req.resolved_at = datetime.utcnow()
    db.commit()
    db.refresh(req)
    out = _serialize(req)
    await ws_manager.broadcast_event(
        "waiter_request_updated",
        out.model_dump(mode="json"),
        admin=True,
        kitchen=True,
        table_number=req.table.table_number if req.table else None,
    )
    return out
