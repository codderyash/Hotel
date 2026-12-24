"""Local database backup helper (creates portable SQL/JSON snapshots in backups/)."""

from datetime import datetime
import json
from pathlib import Path
from typing import List

from sqlalchemy.orm import Session

from app.config import BACKUPS_DIR
from app.models import (
    Category,
    Feedback,
    Invoice,
    MenuItem,
    Order,
    OrderItem,
    Payment,
    Restaurant,
    RestaurantTable,
    WaiterRequest,
)


def create_json_snapshot(db: Session, restaurant_id: int) -> dict:
    """Create a portable offline JSON backup snapshot of restaurant operational data."""
    BACKUPS_DIR.mkdir(parents=True, exist_ok=True)
    timestamp = datetime.utcnow().strftime("%Y%m%d_%H%M%S")
    filename = f"scanserve_backup_{restaurant_id}_{timestamp}.json"
    filepath = BACKUPS_DIR / filename

    def _dump(rows):
        result = []
        for row in rows:
            data = {}
            for col in row.__table__.columns:
                val = getattr(row, col.name)
                data[col.name] = str(val) if val is not None else None
            result.append(data)
        return result

    payload = {
        "created_at": datetime.utcnow().isoformat(),
        "restaurant_id": restaurant_id,
        "restaurants": _dump(
            db.query(Restaurant).filter(Restaurant.id == restaurant_id).all()
        ),
        "tables": _dump(
            db.query(RestaurantTable)
            .filter(RestaurantTable.restaurant_id == restaurant_id)
            .all()
        ),
        "categories": _dump(
            db.query(Category).filter(Category.restaurant_id == restaurant_id).all()
        ),
        "menu_items": _dump(
            db.query(MenuItem).filter(MenuItem.restaurant_id == restaurant_id).all()
        ),
        "orders": _dump(
            db.query(Order).filter(Order.restaurant_id == restaurant_id).all()
        ),
        "order_items": _dump(
            db.query(OrderItem)
            .join(Order, OrderItem.order_id == Order.id)
            .filter(Order.restaurant_id == restaurant_id)
            .all()
        ),
        "invoices": _dump(
            db.query(Invoice).filter(Invoice.restaurant_id == restaurant_id).all()
        ),
        "payments": _dump(
            db.query(Payment).filter(Payment.restaurant_id == restaurant_id).all()
        ),
        "waiter_requests": _dump(
            db.query(WaiterRequest)
            .filter(WaiterRequest.restaurant_id == restaurant_id)
            .all()
        ),
        "feedback": _dump(
            db.query(Feedback).filter(Feedback.restaurant_id == restaurant_id).all()
        ),
    }

    filepath.write_text(json.dumps(payload, indent=2), encoding="utf-8")
    return {
        "filename": filename,
        "size_bytes": filepath.stat().st_size,
        "created_at": payload["created_at"],
    }


def list_backups() -> List[dict]:
    BACKUPS_DIR.mkdir(parents=True, exist_ok=True)
    files = sorted(
        [p for p in BACKUPS_DIR.iterdir() if p.is_file() and p.suffix in (".json", ".sql")],
        key=lambda p: p.stat().st_mtime,
        reverse=True,
    )
    return [
        {
            "filename": p.name,
            "size_bytes": p.stat().st_size,
            "modified_at": datetime.fromtimestamp(p.stat().st_mtime).isoformat(),
        }
        for p in files
    ]
