"""Transactional billing, invoice generation and manual payment recording."""

from datetime import datetime
from decimal import Decimal, ROUND_HALF_UP
import secrets
from typing import List, Optional

from fastapi import HTTPException, status
from sqlalchemy import func
from sqlalchemy.orm import Session, joinedload

from app.models import (
    Invoice,
    Order,
    OrderItem,
    Payment,
    Restaurant,
    RestaurantTable,
    TableSession,
    User,
    WaiterRequest,
)
from app.schemas.schemas import InvoiceOut
from app.utils.audit import write_audit_log

TWO_PLACES = Decimal("0.01")


def _money(value: Decimal) -> Decimal:
    return value.quantize(TWO_PLACES, rounding=ROUND_HALF_UP)


def _generate_invoice_number(db: Session, restaurant_id: int) -> str:
    prefix = datetime.utcnow().strftime("INV-%Y%m%d-")
    count = (
        db.query(func.count(Invoice.id))
        .filter(
            Invoice.restaurant_id == restaurant_id,
            Invoice.invoice_number.like(f"{prefix}%"),
        )
        .scalar()
        or 0
    )
    for offset in range(1, 50):
        candidate = f"{prefix}{count + offset:04d}"
        if not db.query(Invoice.id).filter(Invoice.invoice_number == candidate).first():
            return candidate
    return f"{prefix}{secrets.token_hex(3).upper()}"


def get_invoice_line_items(db: Session, invoice: Invoice) -> List[OrderItem]:
    if invoice.table_session_id:
        orders = (
            db.query(Order)
            .options(joinedload(Order.items))
            .filter(
                Order.table_session_id == invoice.table_session_id,
                Order.status != "cancelled",
            )
            .all()
        )
        items: List[OrderItem] = []
        for order in orders:
            items.extend(order.items)
        return items
    if invoice.order_id:
        order = (
            db.query(Order)
            .options(joinedload(Order.items))
            .filter(Order.id == invoice.order_id)
            .first()
        )
        return order.items if order else []
    return []


def serialize_invoice(db: Session, invoice: Invoice) -> InvoiceOut:
    balance_due = max(Decimal("0.00"), _money(invoice.total_amount - invoice.amount_paid))
    return InvoiceOut(
        id=invoice.id,
        invoice_number=invoice.invoice_number,
        restaurant_id=invoice.restaurant_id,
        table_id=invoice.table_id,
        table_number=invoice.table.table_number if invoice.table else None,
        table_session_id=invoice.table_session_id,
        order_id=invoice.order_id,
        customer_name=invoice.customer_name,
        subtotal=invoice.subtotal,
        item_discount_amount=invoice.item_discount_amount,
        bill_discount_amount=invoice.bill_discount_amount,
        tax_name=invoice.tax_name,
        tax_rate=invoice.tax_rate,
        tax_amount=invoice.tax_amount,
        total_amount=invoice.total_amount,
        amount_paid=invoice.amount_paid,
        balance_due=balance_due,
        payment_status=invoice.payment_status,
        notes=invoice.notes,
        issued_at=invoice.issued_at,
        paid_at=invoice.paid_at,
        payments=invoice.payments,
        line_items=get_invoice_line_items(db, invoice),
    )


def generate_invoice_transaction(
    db: Session,
    *,
    restaurant: Restaurant,
    user: User,
    table_session_id: Optional[int] = None,
    order_id: Optional[int] = None,
    bill_discount_amount: Decimal = Decimal("0.00"),
    customer_name: Optional[str] = None,
    notes: Optional[str] = None,
    ip_address: Optional[str] = None,
) -> Invoice:
    """Create or update an unpaid invoice for a table session or single order."""
    if not table_session_id and not order_id:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Provide either table_session_id or order_id to generate a bill.",
        )

    orders: List[Order] = []
    table_id: Optional[int] = None
    existing: Optional[Invoice] = None

    if table_session_id:
        session = (
            db.query(TableSession)
            .filter(
                TableSession.id == table_session_id,
                TableSession.restaurant_id == restaurant.id,
            )
            .first()
        )
        if not session:
            raise HTTPException(status_code=404, detail="Table session not found.")
        table_id = session.table_id
        orders = (
            db.query(Order)
            .filter(
                Order.table_session_id == session.id,
                Order.status != "cancelled",
            )
            .all()
        )
        existing = (
            db.query(Invoice)
            .filter(
                Invoice.table_session_id == session.id,
                Invoice.payment_status != "void",
            )
            .first()
        )
        if session.status == "active":
            session.status = "billing"
    else:
        order = (
            db.query(Order)
            .filter(Order.id == order_id, Order.restaurant_id == restaurant.id)
            .first()
        )
        if not order:
            raise HTTPException(status_code=404, detail="Order not found.")
        if order.status == "cancelled":
            raise HTTPException(
                status_code=400, detail="Cannot generate invoice for a cancelled order."
            )
        table_id = order.table_id
        orders = [order]
        existing = (
            db.query(Invoice)
            .filter(Invoice.order_id == order.id, Invoice.payment_status != "void")
            .first()
        )

    if not orders:
        raise HTTPException(
            status_code=400, detail="No billable (non-cancelled) orders found."
        )

    subtotal = _money(sum((Decimal(o.subtotal) for o in orders), Decimal("0.00")))
    item_discount = _money(
        sum((Decimal(o.discount_amount) for o in orders), Decimal("0.00"))
    )
    after_item_discount = max(Decimal("0.00"), subtotal - item_discount)
    extra_discount = min(_money(bill_discount_amount), after_item_discount)
    taxable = _money(after_item_discount - extra_discount)
    tax_rate = Decimal(restaurant.tax_rate or 0)
    tax_amount = _money(taxable * tax_rate / Decimal("100.00"))
    total_amount = _money(taxable + tax_amount)

    if existing and existing.payment_status == "paid":
        return existing

    if existing:
        existing.subtotal = subtotal
        existing.item_discount_amount = item_discount
        existing.bill_discount_amount = extra_discount
        existing.tax_name = restaurant.tax_name
        existing.tax_rate = tax_rate
        existing.tax_amount = tax_amount
        existing.total_amount = total_amount
        if customer_name:
            existing.customer_name = customer_name
        if notes:
            existing.notes = notes
        invoice = existing
    else:
        invoice = Invoice(
            invoice_number=_generate_invoice_number(db, restaurant.id),
            restaurant_id=restaurant.id,
            table_id=table_id,
            table_session_id=table_session_id,
            order_id=order_id if not table_session_id else None,
            customer_name=customer_name or (orders[0].customer_name if orders else None),
            subtotal=subtotal,
            item_discount_amount=item_discount,
            bill_discount_amount=extra_discount,
            tax_name=restaurant.tax_name,
            tax_rate=tax_rate,
            tax_amount=tax_amount,
            total_amount=total_amount,
            amount_paid=Decimal("0.00"),
            payment_status="unpaid",
            notes=notes,
            generated_by_user_id=user.id,
            issued_at=datetime.utcnow(),
        )
        db.add(invoice)

    db.flush()
    write_audit_log(
        db,
        action="invoice.generated",
        entity_type="invoice",
        entity_id=invoice.invoice_number,
        restaurant_id=restaurant.id,
        user=user,
        details={"total_amount": str(total_amount), "table_session_id": table_session_id},
        ip_address=ip_address,
    )
    db.commit()
    db.refresh(invoice)
    return invoice


def record_manual_payment_transaction(
    db: Session,
    *,
    invoice: Invoice,
    payment_method: str,
    amount: Decimal,
    reference_number: Optional[str],
    verification_note: Optional[str],
    user: User,
    ip_address: Optional[str] = None,
) -> Invoice:
    """Record a cash or staff-verified external UPI/card payment safely.

    Never claims automatic online payment confirmation.
    """
    if invoice.payment_status == "void":
        raise HTTPException(status_code=400, detail="Cannot pay a voided invoice.")

    pay_amount = _money(amount)
    remaining = max(Decimal("0.00"), _money(invoice.total_amount - invoice.amount_paid))
    if pay_amount > remaining + Decimal("0.01"):
        raise HTTPException(
            status_code=400,
            detail=f"Payment amount ({pay_amount}) exceeds balance due ({remaining}).",
        )

    default_note = {
        "cash": "Cash received by staff",
        "upi_manual": "Externally completed UPI payment manually verified by staff",
        "card_manual": "Card terminal payment manually verified by staff",
    }[payment_method]

    payment = Payment(
        restaurant_id=invoice.restaurant_id,
        invoice_id=invoice.id,
        order_id=invoice.order_id,
        payment_method=payment_method,
        amount=pay_amount,
        reference_number=reference_number.strip() if reference_number else None,
        verification_note=(verification_note.strip() if verification_note else default_note),
        status="completed",
        recorded_by_user_id=user.id,
        paid_at=datetime.utcnow(),
    )
    db.add(payment)

    invoice.amount_paid = _money(invoice.amount_paid + pay_amount)
    if invoice.amount_paid >= invoice.total_amount - Decimal("0.01"):
        now = datetime.utcnow()
        invoice.payment_status = "paid"
        invoice.paid_at = now
        # Mark linked orders as completed if open
        if invoice.table_session_id:
            session_orders = (
                db.query(Order)
                .filter(
                    Order.table_session_id == invoice.table_session_id,
                    Order.status.in_(["placed", "accepted", "preparing", "ready", "served"]),
                )
                .all()
            )
            for o in session_orders:
                o.status = "completed"
                o.completed_at = now
            # Automatically close the paid session & free the table (no manual Clear Table needed)
            sess = (
                db.query(TableSession)
                .filter(TableSession.id == invoice.table_session_id)
                .first()
            )
            if sess and sess.status != "closed":
                sess.status = "closed"
                sess.closed_at = now
                sess.closed_by_user_id = user.id
        elif invoice.order_id:
            order = db.query(Order).filter(Order.id == invoice.order_id).first()
            if order and order.status in ("placed", "accepted", "preparing", "ready", "served"):
                order.status = "completed"
                order.completed_at = now

        # Flush status changes (autoflush=False) before checking remaining open orders
        db.flush()

        # Free table automatically if no remaining active orders remain on it
        if invoice.table_id:
            remaining_open = (
                db.query(Order.id)
                .filter(
                    Order.table_id == invoice.table_id,
                    Order.status.in_(["placed", "accepted", "preparing", "ready", "served"]),
                )
                .first()
            )
            if not remaining_open:
                tbl = (
                    db.query(RestaurantTable)
                    .filter(RestaurantTable.id == invoice.table_id)
                    .first()
                )
                if tbl:
                    tbl.status = "available"
                db.query(TableSession).filter(
                    TableSession.table_id == invoice.table_id,
                    TableSession.status.in_(["active", "billing"]),
                ).update(
                    {"status": "closed", "closed_at": now, "closed_by_user_id": user.id},
                    synchronize_session=False,
                )
                db.query(WaiterRequest).filter(
                    WaiterRequest.table_id == invoice.table_id,
                    WaiterRequest.status.in_(["pending", "acknowledged"]),
                ).update({"status": "resolved", "resolved_at": now}, synchronize_session=False)
    else:
        invoice.payment_status = "partially_paid"

    write_audit_log(
        db,
        action="payment.recorded",
        entity_type="invoice",
        entity_id=invoice.invoice_number,
        restaurant_id=invoice.restaurant_id,
        user=user,
        details={
            "method": payment_method,
            "amount": str(pay_amount),
            "reference": reference_number,
            "status": invoice.payment_status,
        },
        ip_address=ip_address,
    )

    db.commit()
    db.refresh(invoice)
    return invoice
