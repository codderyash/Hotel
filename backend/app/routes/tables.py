"""Table management, QR code generation, PNG download and session reset routes."""

from datetime import datetime
from decimal import Decimal
from pathlib import Path
from typing import List, Optional

from fastapi import APIRouter, Depends, HTTPException, Query, status
from fastapi.responses import FileResponse
from sqlalchemy.orm import Session

from app.config import QR_CODES_DIR
from app.database import get_db
from app.models import (
    Order,
    Restaurant,
    RestaurantTable,
    TableSession,
    User,
    WaiterRequest,
)
from app.schemas.schemas import (
    RestaurantOut,
    TableCreateRequest,
    TableOut,
    TableSessionResolveResponse,
    TableUpdateRequest,
)
from app.security.auth import require_roles, resolve_restaurant_scope
from app.services.order_service import get_or_create_active_session
from app.services.qr_service import (
    build_table_qr_url,
    generate_qr_token,
    generate_table_qr_image,
)
from app.utils.audit import write_audit_log
from app.ws_manager import ws_manager

router = APIRouter(prefix="/api/tables", tags=["Tables & QR Codes"])


def _serialize_table(db: Session, table: RestaurantTable) -> TableOut:
    active_session = (
        db.query(TableSession)
        .filter(
            TableSession.table_id == table.id,
            TableSession.status.in_(["active", "billing"]),
        )
        .order_by(TableSession.started_at.desc())
        .first()
    )
    active_orders = []
    if active_session:
        active_orders = (
            db.query(Order)
            .filter(
                Order.table_session_id == active_session.id,
                Order.status != "cancelled",
            )
            .all()
        )
    total = sum((Decimal(o.total_amount) for o in active_orders), Decimal("0.00"))
    return TableOut(
        id=table.id,
        restaurant_id=table.restaurant_id,
        table_number=table.table_number,
        display_name=table.display_name,
        section=table.section,
        capacity=table.capacity,
        qr_token=table.qr_token,
        qr_image_path=table.qr_image_path,
        qr_url=build_table_qr_url(table.table_number, table.qr_token),
        status=table.status,
        is_active=table.is_active,
        active_session_id=active_session.id if active_session else None,
        active_order_count=len(active_orders),
        active_session_total=total,
    )


@router.get("/resolve", response_model=TableSessionResolveResponse)
def resolve_table_from_qr(
    table: int = Query(ge=1, le=999),
    token: Optional[str] = Query(default=None),
    db: Session = Depends(get_db),
):
    """Resolve a scanned QR code into a valid temporary table session."""
    restaurant = db.query(Restaurant).filter(Restaurant.is_active == True).first()  # noqa: E712
    if not restaurant:
        raise HTTPException(status_code=404, detail="Restaurant is not active.")

    tbl = (
        db.query(RestaurantTable)
        .filter(
            RestaurantTable.restaurant_id == restaurant.id,
            RestaurantTable.table_number == table,
            RestaurantTable.is_active == True,  # noqa: E712
        )
        .first()
    )
    if not tbl:
        raise HTTPException(status_code=404, detail=f"Table {table} was not found.")

    if token:
        if token != tbl.qr_token and not restaurant.allow_legacy_table_url:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Invalid or expired table QR code. Please scan the latest QR on your table.",
            )
    elif not restaurant.allow_legacy_table_url:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="QR security token is required. Please scan the table QR code directly.",
        )

    session = get_or_create_active_session(db, tbl)
    db.commit()
    db.refresh(session)

    return TableSessionResolveResponse(
        restaurant=RestaurantOut.model_validate(restaurant),
        table_id=tbl.id,
        table_number=tbl.table_number,
        display_name=tbl.display_name,
        section=tbl.section,
        session_id=session.id,
        session_token=session.session_token,
        session_status=session.status,
    )


@router.get("", response_model=List[TableOut])
def list_tables(
    include_inactive: bool = Query(default=False),
    _current_user: User = Depends(require_roles("admin", "kitchen", "staff", "super_admin")),
    db: Session = Depends(get_db),
):
    rest_id = resolve_restaurant_scope(_current_user)
    query = db.query(RestaurantTable).filter(RestaurantTable.restaurant_id == rest_id)
    if not include_inactive:
        query = query.filter(RestaurantTable.is_active == True)  # noqa: E712
    tables = query.order_by(RestaurantTable.table_number.asc()).all()
    return [_serialize_table(db, t) for t in tables]


@router.post("", response_model=TableOut, status_code=201)
def create_table(
    payload: TableCreateRequest,
    current_user: User = Depends(require_roles("admin", "super_admin")),
    db: Session = Depends(get_db),
):
    rest_id = resolve_restaurant_scope(current_user)
    restaurant = db.query(Restaurant).filter(Restaurant.id == rest_id).first()
    if not restaurant:
        raise HTTPException(status_code=404, detail="Restaurant not found.")

    exists = (
        db.query(RestaurantTable)
        .filter(
            RestaurantTable.restaurant_id == rest_id,
            RestaurantTable.table_number == payload.table_number,
        )
        .first()
    )
    if exists:
        raise HTTPException(
            status_code=409, detail=f"Table {payload.table_number} already exists."
        )

    table = RestaurantTable(
        restaurant_id=rest_id,
        table_number=payload.table_number,
        display_name=(payload.display_name or f"Table {payload.table_number}").strip(),
        section=payload.section.strip(),
        capacity=payload.capacity,
        qr_token=generate_qr_token(payload.table_number),
        status="available",
    )
    db.add(table)
    db.flush()

    rel_path, _ = generate_table_qr_image(table, restaurant_name=restaurant.name)
    table.qr_image_path = rel_path

    write_audit_log(
        db,
        action="table.created",
        entity_type="table",
        entity_id=table.table_number,
        user=current_user,
    )
    db.commit()
    db.refresh(table)
    return _serialize_table(db, table)


@router.put("/{table_id}", response_model=TableOut)
def update_table(
    table_id: int,
    payload: TableUpdateRequest,
    current_user: User = Depends(require_roles("admin", "super_admin")),
    db: Session = Depends(get_db),
):
    rest_id = resolve_restaurant_scope(current_user)
    table = (
        db.query(RestaurantTable)
        .filter(
            RestaurantTable.id == table_id, RestaurantTable.restaurant_id == rest_id
        )
        .first()
    )
    if not table:
        raise HTTPException(status_code=404, detail="Table not found.")
    for k, v in payload.model_dump(exclude_unset=True).items():
        setattr(table, k, v)
    db.commit()
    db.refresh(table)
    return _serialize_table(db, table)


@router.delete("/{table_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_table(
    table_id: int,
    current_user: User = Depends(require_roles("admin", "super_admin")),
    db: Session = Depends(get_db),
):
    rest_id = resolve_restaurant_scope(current_user)
    table = (
        db.query(RestaurantTable)
        .filter(
            RestaurantTable.id == table_id, RestaurantTable.restaurant_id == rest_id
        )
        .first()
    )
    if not table:
        raise HTTPException(status_code=404, detail="Table not found.")
    write_audit_log(
        db,
        action="table.deleted",
        entity_type="table",
        entity_id=table.table_number,
        user=current_user,
    )
    db.delete(table)
    db.commit()


@router.post("/{table_id}/regenerate-qr", response_model=TableOut)
def regenerate_table_qr(
    table_id: int,
    rotate_token: bool = Query(default=False),
    current_user: User = Depends(require_roles("admin", "super_admin")),
    db: Session = Depends(get_db),
):
    """Regenerate PNG QR code (e.g. after LAN IP changes). Optionally rotate secret token."""
    rest_id = resolve_restaurant_scope(current_user)
    restaurant = db.query(Restaurant).filter(Restaurant.id == rest_id).first()
    table = (
        db.query(RestaurantTable)
        .filter(
            RestaurantTable.id == table_id, RestaurantTable.restaurant_id == rest_id
        )
        .first()
    )
    if not table or not restaurant:
        raise HTTPException(status_code=404, detail="Table not found.")

    if rotate_token:
        table.qr_token = generate_qr_token(table.table_number)

    rel_path, _ = generate_table_qr_image(
        table,
        restaurant_name=restaurant.name,
        marathi_name=restaurant.tagline,
        logo_url=restaurant.logo_url,
    )
    table.qr_image_path = rel_path
    write_audit_log(
        db,
        action="table.qr_regenerated",
        entity_type="table",
        entity_id=table.table_number,
        user=current_user,
        details={"rotate_token": rotate_token},
    )
    db.commit()
    db.refresh(table)
    return _serialize_table(db, table)


@router.post("/regenerate-all-qr")
def regenerate_all_qr_codes(
    current_user: User = Depends(require_roles("admin", "super_admin")),
    db: Session = Depends(get_db),
):
    """Regenerate QR code PNGs for active tables using the current LAN IP address."""
    rest_id = resolve_restaurant_scope(current_user)
    restaurant = db.query(Restaurant).filter(Restaurant.id == rest_id).first()
    tables = (
        db.query(RestaurantTable)
        .filter(
            RestaurantTable.restaurant_id == rest_id,
            RestaurantTable.is_active == True,  # noqa: E712
        )
        .order_by(RestaurantTable.table_number.asc())
        .all()
    )
    generated = []
    for table in tables:
        rel_path, url = generate_table_qr_image(
            table,
            restaurant_name=restaurant.name if restaurant else "Shree Prasad Khanaval",
            marathi_name=restaurant.tagline if restaurant else "श्री प्रसाद खानावळ",
            logo_url=restaurant.logo_url if restaurant else None,
        )
        table.qr_image_path = rel_path
        generated.append({"table_number": table.table_number, "qr_url": url, "path": rel_path})
    db.commit()
    return {"count": len(generated), "tables": generated}


@router.get("/{table_id}/qr-download")
def download_table_qr_png(
    table_id: int,
    db: Session = Depends(get_db),
):
    table = db.query(RestaurantTable).filter(RestaurantTable.id == table_id).first()
    if not table:
        raise HTTPException(status_code=404, detail="Table not found.")
    path = QR_CODES_DIR / f"table_{table.table_number}.png"
    if not path.exists():
        restaurant = (
            db.query(Restaurant).filter(Restaurant.id == table.restaurant_id).first()
        )
        generate_table_qr_image(
            table, restaurant_name=restaurant.name if restaurant else "ScanServe"
        )
    return FileResponse(
        path=str(path),
        media_type="image/png",
        filename=f"ScanServe_Table_{table.table_number}_QR.png",
    )


@router.post("/{table_id}/reset-session", response_model=TableOut)
async def reset_table_session(
    table_id: int,
    current_user: User = Depends(require_roles("admin", "staff", "super_admin")),
    db: Session = Depends(get_db),
):
    """Close active session(s) for a table and mark the table available for new guests."""
    rest_id = resolve_restaurant_scope(current_user)
    table = (
        db.query(RestaurantTable)
        .filter(
            RestaurantTable.id == table_id, RestaurantTable.restaurant_id == rest_id
        )
        .first()
    )
    if not table:
        raise HTTPException(status_code=404, detail="Table not found.")

    active_sessions = (
        db.query(TableSession)
        .filter(
            TableSession.table_id == table.id,
            TableSession.status.in_(["active", "billing"]),
        )
        .all()
    )
    now = datetime.utcnow()
    closed_tokens = []
    for session in active_sessions:
        session.status = "closed"
        session.closed_at = now
        session.closed_by_user_id = current_user.id
        closed_tokens.append(session.session_token)

    # Resolve any open waiter requests for this table
    db.query(WaiterRequest).filter(
        WaiterRequest.table_id == table.id,
        WaiterRequest.status.in_(["pending", "acknowledged"]),
    ).update({"status": "resolved", "resolved_at": now}, synchronize_session=False)

    table.status = "available"
    write_audit_log(
        db,
        action="table.session_reset",
        entity_type="table",
        entity_id=table.table_number,
        user=current_user,
        details={"closed_sessions": len(closed_tokens)},
    )
    db.commit()
    db.refresh(table)

    await ws_manager.broadcast_event(
        "table_reset",
        {"table_number": table.table_number, "status": "available"},
        admin=True,
        kitchen=True,
        table_number=table.table_number,
    )
    for tok in closed_tokens:
        await ws_manager.broadcast_event(
            "session_closed",
            {"table_number": table.table_number},
            session_token=tok,
        )

    return _serialize_table(db, table)
