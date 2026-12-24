"""Analytics, KPIs, best-sellers and sales chart aggregations."""

from datetime import datetime, timedelta
from decimal import Decimal

from sqlalchemy import func
from sqlalchemy.orm import Session

from app.models import (
    Invoice,
    Order,
    OrderItem,
    RestaurantTable,
    WaiterRequest,
)


def _start_of_day(dt: datetime) -> datetime:
    return dt.replace(hour=0, minute=0, second=0, microsecond=0)


def get_dashboard_overview(db: Session, restaurant_id: int) -> dict:
    """Compute real-time KPIs, sales trend charts and best-selling menu items."""
    now = datetime.utcnow()
    today_start = _start_of_day(now)

    today_orders = (
        db.query(Order)
        .filter(
            Order.restaurant_id == restaurant_id,
            Order.placed_at >= today_start,
        )
        .all()
    )

    valid_today = [o for o in today_orders if o.status != "cancelled"]
    today_revenue = sum((Decimal(o.total_amount) for o in valid_today), Decimal("0.00"))
    today_order_count = len(valid_today)
    avg_order_value = (
        round(float(today_revenue) / today_order_count, 2)
        if today_order_count > 0
        else 0.0
    )

    pending_orders = (
        db.query(func.count(Order.id))
        .filter(
            Order.restaurant_id == restaurant_id,
            Order.status.in_(["placed", "accepted", "preparing", "ready"]),
        )
        .scalar()
        or 0
    )
    completed_orders_today = sum(1 for o in today_orders if o.status == "completed")
    active_tables = (
        db.query(func.count(RestaurantTable.id))
        .filter(
            RestaurantTable.restaurant_id == restaurant_id,
            RestaurantTable.is_active == True,  # noqa: E712
            RestaurantTable.status == "occupied",
        )
        .scalar()
        or 0
    )
    total_tables = (
        db.query(func.count(RestaurantTable.id))
        .filter(
            RestaurantTable.restaurant_id == restaurant_id,
            RestaurantTable.is_active == True,  # noqa: E712
        )
        .scalar()
        or 0
    )
    pending_waiter_requests = (
        db.query(func.count(WaiterRequest.id))
        .filter(
            WaiterRequest.restaurant_id == restaurant_id,
            WaiterRequest.status.in_(["pending", "acknowledged"]),
        )
        .scalar()
        or 0
    )

    # All-time paid revenue from invoices
    paid_revenue = (
        db.query(func.coalesce(func.sum(Invoice.amount_paid), 0))
        .filter(Invoice.restaurant_id == restaurant_id)
        .scalar()
        or 0
    )

    # Best-selling items (top 6, last 30 days)
    thirty_days_ago = today_start - timedelta(days=30)
    top_rows = (
        db.query(
            OrderItem.item_name_snapshot.label("name"),
            OrderItem.is_veg_snapshot.label("is_veg"),
            func.sum(OrderItem.quantity).label("quantity"),
            func.sum(OrderItem.line_total).label("revenue"),
        )
        .join(Order, OrderItem.order_id == Order.id)
        .filter(
            Order.restaurant_id == restaurant_id,
            Order.status != "cancelled",
            Order.placed_at >= thirty_days_ago,
        )
        .group_by(OrderItem.item_name_snapshot, OrderItem.is_veg_snapshot)
        .order_by(func.sum(OrderItem.quantity).desc())
        .limit(6)
        .all()
    )
    best_sellers = [
        {
            "name": row.name,
            "is_veg": bool(row.is_veg),
            "quantity": int(row.quantity or 0),
            "revenue": float(row.revenue or 0),
        }
        for row in top_rows
    ]

    # Daily chart (last 7 days)
    recent_orders = (
        db.query(Order)
        .filter(
            Order.restaurant_id == restaurant_id,
            Order.status != "cancelled",
            Order.placed_at >= today_start - timedelta(days=89),
        )
        .all()
    )

    daily_map = {}
    for i in range(6, -1, -1):
        day = (today_start - timedelta(days=i)).strftime("%Y-%m-%d")
        label = (today_start - timedelta(days=i)).strftime("%a")
        daily_map[day] = {"label": label, "date": day, "revenue": 0.0, "orders": 0}

    for o in recent_orders:
        d = o.placed_at.strftime("%Y-%m-%d")
        if d in daily_map:
            daily_map[d]["revenue"] += float(o.total_amount)
            daily_map[d]["orders"] += 1

    # Weekly chart (last 4 weeks)
    weekly_data = []
    for w in range(3, -1, -1):
        w_end = today_start - timedelta(days=w * 7) + timedelta(days=1)
        w_start = w_end - timedelta(days=7)
        w_orders = [o for o in recent_orders if w_start <= o.placed_at < w_end]
        weekly_data.append(
            {
                "label": f"Week {4 - w}",
                "revenue": round(sum(float(o.total_amount) for o in w_orders), 2),
                "orders": len(w_orders),
            }
        )

    # Monthly chart (last 3 months rolling buckets)
    monthly_data = []
    for m in range(2, -1, -1):
        m_end = today_start - timedelta(days=m * 30) + timedelta(days=1)
        m_start = m_end - timedelta(days=30)
        m_orders = [o for o in recent_orders if m_start <= o.placed_at < m_end]
        monthly_data.append(
            {
                "label": m_start.strftime("%b %d") + " - " + (m_end - timedelta(days=1)).strftime("%b %d"),
                "revenue": round(sum(float(o.total_amount) for o in m_orders), 2),
                "orders": len(m_orders),
            }
        )

    return {
        "kpis": {
            "today_revenue": round(float(today_revenue), 2),
            "today_orders": today_order_count,
            "active_tables": active_tables,
            "total_tables": total_tables,
            "pending_orders": pending_orders,
            "completed_orders_today": completed_orders_today,
            "avg_order_value": avg_order_value,
            "pending_waiter_requests": pending_waiter_requests,
            "total_paid_revenue": round(float(paid_revenue), 2),
        },
        "best_sellers": best_sellers,
        "charts": {
            "daily": [
                {**v, "revenue": round(v["revenue"], 2)} for v in daily_map.values()
            ],
            "weekly": weekly_data,
            "monthly": monthly_data,
        },
    }
