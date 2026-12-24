"""Order creation, tracking, kitchen workflow and admin order history routes."""

from datetime import datetime
from typing import List, Optional

from fastapi import APIRouter, Depends, HTTPException, Query, Request, status
from sqlalchemy.orm import Session, joinedload

from app.database import get_db
from app.models import Order, Restaurant, RestaurantTable, TableSession, User
from app.schemas.schemas import (
    CustomerOrderCreateRequest,
    ManualOrderCreateRequest,
    OrderOut,
    OrderStatusUpdateRequest,
)
from app.security.auth import require_roles, resolve_restaurant_scope
from app.services.order_service import (
    create_order_transaction,
    get_or_create_active_session,
    load_order_full,
    serialize_order,
    transition_order_status,
)
from app.ws_manager import ws_manager

router = APIRouter(prefix="/api/orders", tags=["Orders"])


def _get_active_restaurant(db: Session) -> Restaurant:
    rest = db.query(Restaurant).filter(Restaurant.is_active == True).first()  # noqa: E712
    if not rest:
        raise HTTPException(status_code=404, detail="Restaurant is not active.")
    return rest


@router.post("/customer", response_model=OrderOut, status_code=status.HTTP_201_CREATED)
async def place_customer_order(
    payload: CustomerOrderCreateRequest,
    request: Request,
    db: Session = Depends(get_db),
):
    """Place a customer order from a scanned table QR code with idempotency protection."""
    restaurant = _get_active_restaurant(db)
    table = (
        db.query(RestaurantTable)
        .filter(
            RestaurantTable.restaurant_id == restaurant.id,
            RestaurantTable.table_number == payload.table_number,
            RestaurantTable.is_active == True,  # noqa: E712
        )
        .first()
    )
    if not table:
        raise HTTPException(
            status_code=404, detail=f"Table {payload.table_number} not found."
        )

    if payload.table_token:
        if payload.table_token != table.qr_token and not restaurant.allow_legacy_table_url:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Invalid table QR token.",
            )
    elif not restaurant.allow_legacy_table_url:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="QR token required to place order.",
        )

    session = None
    if payload.session_token:
        session = (
            db.query(TableSession)
            .filter(
                TableSession.session_token == payload.session_token,
                TableSession.table_id == table.id,
                TableSession.status.in_(["active", "billing"]),
            )
            .first()
        )
    if not session:
        session = get_or_create_active_session(db, table)
        db.flush()

    order, is_duplicate = create_order_transaction(
        db,
        restaurant=restaurant,
        items_req=payload.items,
        source="qr",
        table=table,
        session=session,
        idempotency_key=payload.idempotency_key,
        customer_name=payload.customer_name,
        notes=payload.notes,
        ip_address=request.client.host if request.client else None,
    )
    out = serialize_order(
        order, delayed_minutes=restaurant.delayed_order_minutes, duplicate=is_duplicate
    )

    if not is_duplicate:
        event_payload = out.model_dump(mode="json")
        await ws_manager.broadcast_event(
            "order_created",
            event_payload,
            kitchen=True,
            admin=True,
            session_token=session.session_token,
            table_number=table.table_number,
        )

    return out


@router.get("/track/session/{session_token}", response_model=List[OrderOut])
def track_orders_by_session(session_token: str, db: Session = Depends(get_db)):
    """Fetch all orders belonging to a customer's current table session."""
    session = (
        db.query(TableSession)
        .filter(TableSession.session_token == session_token)
        .first()
    )
    if not session:
        return []
    restaurant = (
        db.query(Restaurant).filter(Restaurant.id == session.restaurant_id).first()
    )
    delayed = restaurant.delayed_order_minutes if restaurant else 15
    orders = (
        db.query(Order)
        .options(
            joinedload(Order.table),
            joinedload(Order.items),
            joinedload(Order.status_history),
        )
        .filter(Order.table_session_id == session.id)
        .order_by(Order.placed_at.desc())
        .all()
    )
    return [serialize_order(o, delayed_minutes=delayed) for o in orders]


@router.get("/track/code/{order_code}", response_model=OrderOut)
def track_order_by_code(order_code: str, db: Session = Depends(get_db)):
    """Track a single order status by its unique order code."""
    order = (
        db.query(Order)
        .options(
            joinedload(Order.table),
            joinedload(Order.items),
            joinedload(Order.status_history),
        )
        .filter(Order.order_code == order_code.strip().upper())
        .first()
    )
    if not order:
        raise HTTPException(status_code=404, detail="Order not found.")
    restaurant = db.query(Restaurant).filter(Restaurant.id == order.restaurant_id).first()
    return serialize_order(
        order, delayed_minutes=restaurant.delayed_order_minutes if restaurant else 15
    )


@router.post("/manual", response_model=OrderOut, status_code=201)
async def create_manual_order(
    payload: ManualOrderCreateRequest,
    request: Request,
    current_user: User = Depends(require_roles("admin", "staff", "super_admin")),
    db: Session = Depends(get_db),
):
    """Create a manual order for walk-in customers or staff-assisted ordering."""
    rest_id = resolve_restaurant_scope(current_user)
    restaurant = db.query(Restaurant).filter(Restaurant.id == rest_id).first()
    if not restaurant:
        raise HTTPException(status_code=404, detail="Restaurant not found.")

    table = None
    session = None
    if payload.table_number is not None:
        table = (
            db.query(RestaurantTable)
            .filter(
                RestaurantTable.restaurant_id == rest_id,
                RestaurantTable.table_number == payload.table_number,
            )
            .first()
        )
        if not table:
            raise HTTPException(status_code=404, detail="Selected table not found.")
        session = get_or_create_active_session(db, table)
        db.flush()

    order, _ = create_order_transaction(
        db,
        restaurant=restaurant,
        items_req=payload.items,
        source="manual",
        table=table,
        session=session,
        customer_name=payload.customer_name,
        notes=payload.notes,
        created_by_user=current_user,
        ip_address=request.client.host if request.client else None,
    )
    out = serialize_order(order, delayed_minutes=restaurant.delayed_order_minutes)
    await ws_manager.broadcast_event(
        "order_created",
        out.model_dump(mode="json"),
        kitchen=True,
        admin=True,
        session_token=session.session_token if session else None,
        table_number=table.table_number if table else None,
    )
    return out


@router.get("/kitchen/live", response_model=List[OrderOut])
def get_kitchen_live_orders(
    current_user: User = Depends(require_roles("kitchen", "admin", "staff", "super_admin")),
    db: Session = Depends(get_db),
):
    """Return active kitchen orders plus recently completed orders for KDS."""
    rest_id = resolve_restaurant_scope(current_user)
    restaurant = db.query(Restaurant).filter(Restaurant.id == rest_id).first()
    delayed = restaurant.delayed_order_minutes if restaurant else 15

    today_start = datetime.utcnow().replace(hour=0, minute=0, second=0, microsecond=0)
    orders = (
        db.query(Order)
        .options(
            joinedload(Order.table),
            joinedload(Order.items),
            joinedload(Order.status_history),
        )
        .filter(
            Order.restaurant_id == rest_id,
            (
                Order.status.in_(["placed", "accepted", "preparing", "ready", "served"])
                | (
                    (Order.status.in_(["completed", "cancelled"]))
                    & (Order.placed_at >= today_start)
                )
            ),
        )
        .order_by(Order.placed_at.asc())
        .all()
    )
    return [serialize_order(o, delayed_minutes=delayed) for o in orders]


@router.get("", response_model=List[OrderOut])
def list_orders(
    search: Optional[str] = Query(default=None, max_length=100),
    status_filter: Optional[str] = Query(default=None, alias="status"),
    table_number: Optional[int] = None,
    date: Optional[str] = Query(default=None, description="YYYY-MM-DD"),
    limit: int = Query(default=100, ge=1, le=500),
    current_user: User = Depends(require_roles("admin", "kitchen", "staff", "super_admin")),
    db: Session = Depends(get_db),
):
    rest_id = resolve_restaurant_scope(current_user)
    restaurant = db.query(Restaurant).filter(Restaurant.id == rest_id).first()
    delayed = restaurant.delayed_order_minutes if restaurant else 15

    query = (
        db.query(Order)
        .options(
            joinedload(Order.table),
            joinedload(Order.items),
            joinedload(Order.status_history),
        )
        .filter(Order.restaurant_id == rest_id)
    )
    if status_filter and status_filter != "all":
        query = query.filter(Order.status == status_filter)
    if table_number is not None:
        query = query.join(RestaurantTable, Order.table_id == RestaurantTable.id).filter(
            RestaurantTable.table_number == table_number
        )
    if date:
        try:
            day_start = datetime.strptime(date, "%Y-%m-%d")
            day_end = day_start.replace(hour=23, minute=59, second=59)
            query = query.filter(Order.placed_at >= day_start, Order.placed_at <= day_end)
        except ValueError:
            raise HTTPException(status_code=400, detail="Invalid date format. Use YYYY-MM-DD.")
    if search and search.strip():
        pat = f"%{search.strip()}%"
        query = query.filter(
            (Order.order_code.ilike(pat)) | (Order.customer_name.ilike(pat))
        )

    orders = query.order_by(Order.placed_at.desc()).limit(limit).all()
    return [serialize_order(o, delayed_minutes=delayed) for o in orders]


@router.patch("/{order_id}/status", response_model=OrderOut)
async def update_order_status(
    order_id: int,
    payload: OrderStatusUpdateRequest,
    request: Request,
    current_user: User = Depends(require_roles("kitchen", "admin", "staff", "super_admin")),
    db: Session = Depends(get_db),
):
    rest_id = resolve_restaurant_scope(current_user)
    order = load_order_full(db, order_id)
    if not order or order.restaurant_id != rest_id:
        raise HTTPException(status_code=404, detail="Order not found.")

    updated = transition_order_status(
        db,
        order=order,
        new_status=payload.status,
        user=current_user,
        note=payload.note,
        cancel_reason=payload.cancel_reason,
        ip_address=request.client.host if request.client else None,
    )
    restaurant = db.query(Restaurant).filter(Restaurant.id == rest_id).first()
    out = serialize_order(
        updated, delayed_minutes=restaurant.delayed_order_minutes if restaurant else 15
    )

    session_token = None
    if updated.table_session_id:
        sess = (
            db.query(TableSession)
            .filter(TableSession.id == updated.table_session_id)
            .first()
        )
        session_token = sess.session_token if sess else None

    await ws_manager.broadcast_event(
        "order_updated",
        out.model_dump(mode="json"),
        kitchen=True,
        admin=True,
        session_token=session_token,
        table_number=updated.table.table_number if updated.table else None,
    )
    return out
