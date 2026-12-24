"""Billing, invoice generation, manual payment recording and CSV sales export."""

import csv
from datetime import datetime
import io
from typing import List, Optional

from fastapi import APIRouter, Depends, HTTPException, Query, Request
from fastapi.responses import StreamingResponse
from sqlalchemy.orm import Session, joinedload

from app.database import get_db
from app.models import Invoice, Order, Restaurant, User
from app.schemas.schemas import (
    InvoiceGenerateRequest,
    InvoiceOut,
    PaymentRecordRequest,
)
from app.security.auth import require_roles, resolve_restaurant_scope
from app.services.billing_service import (
    generate_invoice_transaction,
    record_manual_payment_transaction,
    serialize_invoice,
)
from app.ws_manager import ws_manager

router = APIRouter(prefix="/api/billing", tags=["Billing & Payments"])


@router.get("/invoices", response_model=List[InvoiceOut])
def list_invoices(
    payment_status: Optional[str] = Query(default=None),
    current_user: User = Depends(require_roles("admin", "staff", "super_admin")),
    db: Session = Depends(get_db),
):
    rest_id = resolve_restaurant_scope(current_user)
    query = (
        db.query(Invoice)
        .options(joinedload(Invoice.table), joinedload(Invoice.payments))
        .filter(Invoice.restaurant_id == rest_id)
    )
    if payment_status and payment_status != "all":
        query = query.filter(Invoice.payment_status == payment_status)
    invoices = query.order_by(Invoice.issued_at.desc()).limit(200).all()
    return [serialize_invoice(db, inv) for inv in invoices]


@router.post("/invoices/generate", response_model=InvoiceOut, status_code=201)
def generate_invoice(
    payload: InvoiceGenerateRequest,
    request: Request,
    current_user: User = Depends(require_roles("admin", "staff", "super_admin")),
    db: Session = Depends(get_db),
):
    rest_id = resolve_restaurant_scope(current_user)
    restaurant = db.query(Restaurant).filter(Restaurant.id == rest_id).first()
    if not restaurant:
        raise HTTPException(status_code=404, detail="Restaurant not found.")

    inv = generate_invoice_transaction(
        db,
        restaurant=restaurant,
        user=current_user,
        table_session_id=payload.table_session_id,
        order_id=payload.order_id,
        bill_discount_amount=payload.bill_discount_amount,
        customer_name=payload.customer_name,
        notes=payload.notes,
        ip_address=request.client.host if request.client else None,
    )
    loaded = (
        db.query(Invoice)
        .options(joinedload(Invoice.table), joinedload(Invoice.payments))
        .filter(Invoice.id == inv.id)
        .first()
    )
    return serialize_invoice(db, loaded)


@router.get("/invoices/{invoice_id}", response_model=InvoiceOut)
def get_invoice(
    invoice_id: int,
    current_user: User = Depends(require_roles("admin", "staff", "super_admin")),
    db: Session = Depends(get_db),
):
    rest_id = resolve_restaurant_scope(current_user)
    inv = (
        db.query(Invoice)
        .options(joinedload(Invoice.table), joinedload(Invoice.payments))
        .filter(Invoice.id == invoice_id, Invoice.restaurant_id == rest_id)
        .first()
    )
    if not inv:
        raise HTTPException(status_code=404, detail="Invoice not found.")
    return serialize_invoice(db, inv)


@router.post("/invoices/{invoice_id}/payments", response_model=InvoiceOut)
async def record_payment(
    invoice_id: int,
    payload: PaymentRecordRequest,
    request: Request,
    current_user: User = Depends(require_roles("admin", "staff", "super_admin")),
    db: Session = Depends(get_db),
):
    """Record a cash payment or manually verified external UPI/card payment."""
    rest_id = resolve_restaurant_scope(current_user)
    inv = (
        db.query(Invoice)
        .options(joinedload(Invoice.table), joinedload(Invoice.payments))
        .filter(Invoice.id == invoice_id, Invoice.restaurant_id == rest_id)
        .first()
    )
    if not inv:
        raise HTTPException(status_code=404, detail="Invoice not found.")

    updated = record_manual_payment_transaction(
        db,
        invoice=inv,
        payment_method=payload.payment_method,
        amount=payload.amount,
        reference_number=payload.reference_number,
        verification_note=payload.verification_note,
        user=current_user,
        ip_address=request.client.host if request.client else None,
    )
    loaded = (
        db.query(Invoice)
        .options(joinedload(Invoice.table), joinedload(Invoice.payments))
        .filter(Invoice.id == updated.id)
        .first()
    )
    out = serialize_invoice(db, loaded)
    await ws_manager.broadcast_event(
        "invoice_updated", out.model_dump(mode="json"), admin=True, kitchen=True
    )
    return out


@router.get("/export-csv")
def export_sales_csv(
    from_date: Optional[str] = Query(default=None, description="YYYY-MM-DD"),
    to_date: Optional[str] = Query(default=None, description="YYYY-MM-DD"),
    current_user: User = Depends(require_roles("admin", "super_admin")),
    db: Session = Depends(get_db),
):
    """Export restaurant order and billing records offline as a downloadable CSV."""
    rest_id = resolve_restaurant_scope(current_user)
    query = (
        db.query(Order)
        .options(joinedload(Order.table), joinedload(Order.items))
        .filter(Order.restaurant_id == rest_id)
    )
    if from_date:
        query = query.filter(Order.placed_at >= datetime.strptime(from_date, "%Y-%m-%d"))
    if to_date:
        end = datetime.strptime(to_date, "%Y-%m-%d").replace(
            hour=23, minute=59, second=59
        )
        query = query.filter(Order.placed_at <= end)

    orders = query.order_by(Order.placed_at.desc()).all()

    buffer = io.StringIO()
    writer = csv.writer(buffer)
    writer.writerow(
        [
            "Order Code",
            "Placed At",
            "Table",
            "Source",
            "Status",
            "Items",
            "Subtotal",
            "Discount",
            "Tax Rate (%)",
            "Tax Amount",
            "Total Amount",
            "Cancel Reason",
        ]
    )
    for o in orders:
        items_summary = "; ".join(f"{i.quantity}x {i.item_name_snapshot}" for i in o.items)
        writer.writerow(
            [
                o.order_code,
                o.placed_at.strftime("%Y-%m-%d %H:%M:%S"),
                o.table.display_name if o.table else "Walk-in",
                o.source,
                o.status,
                items_summary,
                f"{o.subtotal:.2f}",
                f"{o.discount_amount:.2f}",
                f"{o.tax_rate:.2f}",
                f"{o.tax_amount:.2f}",
                f"{o.total_amount:.2f}",
                o.cancel_reason or "",
            ]
        )

    buffer.seek(0)
    filename = f"scanserve_sales_report_{datetime.utcnow().strftime('%Y%m%d_%H%M')}.csv"
    return StreamingResponse(
        iter([buffer.getvalue()]),
        media_type="text/csv",
        headers={"Content-Disposition": f'attachment; filename="{filename}"'},
    )
