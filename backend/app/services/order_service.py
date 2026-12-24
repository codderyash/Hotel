"""Transactional order creation, price calculation and status lifecycle service."""

from datetime import datetime
from decimal import Decimal, ROUND_HALF_UP
import secrets
from typing import Optional

from fastapi import HTTPException, status
from sqlalchemy import func
from sqlalchemy.orm import Session, joinedload

from app.models import (
    MenuItem,
    Order,
    OrderItem,
    OrderStatusHistory,
    Restaurant,
    RestaurantTable,
    TableSession,
    User,
)
from app.schemas.schemas import OrderItemCreate, OrderOut
from app.utils.audit import write_audit_log

TWO_PLACES = Decimal("0.01")

VALID_TRANSITIONS = {
    "placed": {"accepted", "preparing", "cancelled"},
    "accepted": {"preparing", "ready", "cancelled"},
    "preparing": {"ready", "cancelled"},
    "ready": {"served", "completed", "cancelled"},
    "served": {"completed"},
    "completed": set(),
    "cancelled": set(),
}


def _money(value: Decimal) -> Decimal:
    return value.quantize(TWO_PLACES, rounding=ROUND_HALF_UP)


def compute_effective_price(price: Decimal, discount_percent: Decimal) -> Decimal:
    if not discount_percent or discount_percent <= 0:
        return _money(price)
    factor = Decimal("1.00") - (discount_percent / Decimal("100.00"))
    return _money(price * factor)


def get_or_create_active_session(
    db: Session,
    table: RestaurantTable,
) -> TableSession:
    """Return the active dining session for a table, creating one if none exists."""
    session = (
        db.query(TableSession)
        .filter(
            TableSession.table_id == table.id,
            TableSession.status.in_(["active", "billing"]),
        )
        .order_by(TableSession.started_at.desc())
        .first()
    )
    if session:
        return session

    session = TableSession(
        restaurant_id=table.restaurant_id,
        table_id=table.id,
        session_token=f"sess_{secrets.token_urlsafe(24)}",
        guest_count=max(1, min(table.capacity, 4)),
        status="active",
        started_at=datetime.utcnow(),
    )
    db.add(session)
    db.flush()
    return session


def _generate_order_code(db: Session, restaurant_id: int) -> str:
    today_prefix = datetime.utcnow().strftime("SS-%Y%m%d-")
    count = (
        db.query(func.count(Order.id))
        .filter(
            Order.restaurant_id == restaurant_id,
            Order.order_code.like(f"{today_prefix}%"),
        )
        .scalar()
        or 0
    )
    for offset in range(1, 50):
        candidate = f"{today_prefix}{count + offset:04d}"
        exists = db.query(Order.id).filter(Order.order_code == candidate).first()
        if not exists:
            return candidate
    return f"{today_prefix}{secrets.token_hex(3).upper()}"


def serialize_order(
    order: Order,
    delayed_minutes: int = 15,
    *,
    duplicate: bool = False,
) -> OrderOut:
    """Convert an Order ORM entity into an API response with computed timers."""
    active_statuses = {"placed", "accepted", "preparing"}
    reference_end = datetime.utcnow() if order.status in active_statuses else (
        order.ready_at or order.completed_at or order.cancelled_at or datetime.utcnow()
    )
    elapsed_seconds = max(0, int((reference_end - order.placed_at).total_seconds()))
    elapsed_minutes = elapsed_seconds // 60
    is_delayed = (
        order.status in active_statuses and elapsed_minutes >= delayed_minutes
    )

    return OrderOut(
        id=order.id,
        order_code=order.order_code,
        restaurant_id=order.restaurant_id,
        table_id=order.table_id,
        table_number=order.table.table_number if order.table else None,
        table_display_name=order.table.display_name if order.table else "Walk-in",
        table_session_id=order.table_session_id,
        source=order.source,
        customer_name=order.customer_name,
        notes=order.notes,
        status=order.status,
        subtotal=order.subtotal,
        discount_amount=order.discount_amount,
        tax_rate=order.tax_rate,
        tax_amount=order.tax_amount,
        total_amount=order.total_amount,
        cancel_reason=order.cancel_reason,
        placed_at=order.placed_at,
        accepted_at=order.accepted_at,
        preparing_at=order.preparing_at,
        ready_at=order.ready_at,
        served_at=order.served_at,
        completed_at=order.completed_at,
        cancelled_at=order.cancelled_at,
        elapsed_minutes=elapsed_minutes,
        is_delayed=is_delayed,
        duplicate=duplicate,
        items=order.items,
        status_history=order.status_history,
    )


def load_order_full(db: Session, order_id: int) -> Order | None:
    return (
        db.query(Order)
        .options(
            joinedload(Order.table),
            joinedload(Order.items),
            joinedload(Order.status_history),
        )
        .filter(Order.id == order_id)
        .first()
    )


def create_order_transaction(
    db: Session,
    *,
    restaurant: Restaurant,
    items_req: list[OrderItemCreate],
    source: str,
    table: Optional[RestaurantTable] = None,
    session: Optional[TableSession] = None,
    idempotency_key: Optional[str] = None,
    customer_name: Optional[str] = None,
    notes: Optional[str] = None,
    created_by_user: Optional[User] = None,
    ip_address: Optional[str] = None,
) -> tuple[Order, bool]:
    """Create an order inside a database transaction.

    - Checks idempotency key to prevent duplicate submissions.
    - Re-fetches all menu items from DB and rejects unavailable ones.
    - Calculates subtotal, item discounts, tax and total strictly on the backend.
    - Snapshots item names & prices so future menu edits never alter past orders.
    """
    if not restaurant.accept_orders and source == "qr":
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Restaurant is temporarily not accepting new QR orders.",
        )

    if idempotency_key:
        existing = (
            db.query(Order)
            .options(
                joinedload(Order.table),
                joinedload(Order.items),
                joinedload(Order.status_history),
            )
            .filter(Order.idempotency_key == idempotency_key)
            .first()
        )
        if existing:
            return existing, True

    requested_ids = sorted({item.menu_item_id for item in items_req})
    menu_items = (
        db.query(MenuItem)
        .filter(
            MenuItem.restaurant_id == restaurant.id,
            MenuItem.id.in_(requested_ids),
        )
        .all()
    )
    menu_map = {m.id: m for m in menu_items}

    missing = [mid for mid in requested_ids if mid not in menu_map]
    if missing:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Menu item(s) not found: {missing}",
        )

    unavailable = [
        menu_map[mid].name for mid in requested_ids if not menu_map[mid].is_available
    ]
    if unavailable:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=(
                "Sorry, the following item(s) are currently unavailable: "
                + ", ".join(unavailable)
            ),
        )

    aps_unpriced = [
        menu_map[mid].name
        for mid in requested_ids
        if Decimal(menu_map[mid].price or 0) <= 0
    ]
    if aps_unpriced:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=(
                "Ask for Price (APS) — please confirm today's price with staff before ordering: "
                + ", ".join(aps_unpriced)
            ),
        )

    subtotal_gross = Decimal("0.00")
    total_discount = Decimal("0.00")
    order_items_orm: list[OrderItem] = []

    for req_item in items_req:
        menu = menu_map[req_item.menu_item_id]
        unit_price = _money(Decimal(menu.price))
        discount_pct = Decimal(menu.discount_percent or 0)
        eff_price = compute_effective_price(unit_price, discount_pct)
        line_gross = _money(unit_price * req_item.quantity)
        line_total = _money(eff_price * req_item.quantity)
        line_discount = line_gross - line_total

        subtotal_gross += line_gross
        total_discount += line_discount

        order_items_orm.append(
            OrderItem(
                menu_item_id=menu.id,
                item_name_snapshot=menu.name,
                is_veg_snapshot=bool(menu.is_veg),
                unit_price_snapshot=unit_price,
                discount_percent_snapshot=discount_pct,
                effective_unit_price=eff_price,
                quantity=req_item.quantity,
                line_total=line_total,
                special_instructions=(
                    req_item.special_instructions.strip()
                    if req_item.special_instructions
                    else None
                ),
            )
        )

    taxable_amount = _money(subtotal_gross - total_discount)
    tax_rate = Decimal(restaurant.tax_rate or 0)
    tax_amount = _money(taxable_amount * tax_rate / Decimal("100.00"))
    grand_total = _money(taxable_amount + tax_amount)

    now = datetime.utcnow()
    order = Order(
        order_code=_generate_order_code(db, restaurant.id),
        restaurant_id=restaurant.id,
        table_id=table.id if table else None,
        table_session_id=session.id if session else None,
        idempotency_key=idempotency_key,
        source=source,
        customer_name=customer_name.strip() if customer_name else None,
        notes=notes.strip() if notes else None,
        status="placed",
        subtotal=subtotal_gross,
        discount_amount=total_discount,
        tax_rate=tax_rate,
        tax_amount=tax_amount,
        total_amount=grand_total,
        created_by_user_id=created_by_user.id if created_by_user else None,
        placed_at=now,
    )
    order.items = order_items_orm
    order.status_history.append(
        OrderStatusHistory(
            from_status=None,
            to_status="placed",
            changed_by_user_id=created_by_user.id if created_by_user else None,
            changed_by_role=(
                created_by_user.role.name
                if created_by_user and created_by_user.role
                else "customer"
            ),
            note="Order placed" if source == "qr" else "Manual walk-in order created",
            created_at=now,
        )
    )

    db.add(order)
    if table and table.status == "available":
        table.status = "occupied"

    write_audit_log(
        db,
        action="order.created",
        entity_type="order",
        entity_id=order.order_code,
        restaurant_id=restaurant.id,
        user=created_by_user,
        actor_role="customer" if not created_by_user else None,
        details={
            "source": source,
            "table_number": table.table_number if table else None,
            "total_amount": str(grand_total),
            "item_count": sum(i.quantity for i in order_items_orm),
        },
        ip_address=ip_address,
    )

    db.commit()
    loaded = load_order_full(db, order.id)
    assert loaded is not None
    return loaded, False


def transition_order_status(
    db: Session,
    *,
    order: Order,
    new_status: str,
    user: User,
    note: Optional[str] = None,
    cancel_reason: Optional[str] = None,
    ip_address: Optional[str] = None,
) -> Order:
    """Validate and apply an order status transition atomically."""
    old_status = order.status
    if new_status == old_status:
        return order

    allowed = VALID_TRANSITIONS.get(old_status, set())
    if new_status not in allowed:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Cannot change order status from '{old_status}' to '{new_status}'.",
        )

    if new_status == "cancelled" and not (cancel_reason or note):
        cancel_reason = "Cancelled by staff"

    now = datetime.utcnow()
    order.status = new_status

    if new_status == "accepted":
        order.accepted_at = now
    elif new_status == "preparing":
        if not order.accepted_at:
            order.accepted_at = now
        order.preparing_at = now
    elif new_status == "ready":
        order.ready_at = now
    elif new_status == "served":
        order.served_at = now
    elif new_status == "completed":
        order.completed_at = now
    elif new_status == "cancelled":
        order.cancelled_at = now
        order.cancel_reason = (cancel_reason or note or "").strip() or None

    # Automatically free the table once all its active orders are completed/cancelled
    if new_status in ("completed", "cancelled") and order.table_id:
        db.flush()
        remaining_open = (
            db.query(Order.id)
            .filter(
                Order.id != order.id,
                Order.table_id == order.table_id,
                Order.status.in_(["placed", "accepted", "preparing", "ready", "served"]),
            )
            .first()
        )
        if not remaining_open:
            tbl = (
                db.query(RestaurantTable)
                .filter(RestaurantTable.id == order.table_id)
                .first()
            )
            if tbl and tbl.status == "occupied":
                tbl.status = "available"

    db.add(
        OrderStatusHistory(
            order_id=order.id,
            from_status=old_status,
            to_status=new_status,
            changed_by_user_id=user.id,
            changed_by_role=user.role.name if user.role else "staff",
            note=(cancel_reason if new_status == "cancelled" else note),
            created_at=now,
        )
    )

    write_audit_log(
        db,
        action="order.status_changed",
        entity_type="order",
        entity_id=order.order_code,
        restaurant_id=order.restaurant_id,
        user=user,
        details={
            "from": old_status,
            "to": new_status,
            "reason": cancel_reason or note,
        },
        ip_address=ip_address,
    )

    db.commit()
    loaded = load_order_full(db, order.id)
    assert loaded is not None
    return loaded
