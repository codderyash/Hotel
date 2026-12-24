"""Automated API integration tests for ScanServe offline core workflows.

Uses an isolated SQLite database so tests never modify existing MySQL databases.
Run with: pytest backend/tests/test_api.py -v
"""

import os
from pathlib import Path
import sys
import tempfile

# Ensure isolated test DB BEFORE importing app modules
_TMP_DB = Path(tempfile.gettempdir()) / "scanserve_pytest.db"
if _TMP_DB.exists():
    _TMP_DB.unlink()

os.environ["DATABASE_URL"] = f"sqlite:///{_TMP_DB.as_posix()}"
os.environ["AUTO_CREATE_TABLES"] = "true"
os.environ["AUTO_SEED_DEMO_DATA"] = "true"
os.environ["JWT_SECRET_KEY"] = "test-secret-key-for-scanserve-automated-suite"

BACKEND_DIR = Path(__file__).resolve().parent.parent
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

from fastapi.testclient import TestClient  # noqa: E402
import pytest  # noqa: E402

from app.main import app  # noqa: E402


@pytest.fixture(scope="module")
def client():
    with TestClient(app) as c:
        yield c


def _login(client: TestClient, email: str, password: str) -> dict:
    resp = client.post("/api/auth/login", json={"email": email, "password": password})
    assert resp.status_code == 200, resp.text
    token = resp.json()["access_token"]
    return {"Authorization": f"Bearer {token}"}


def test_health_endpoint(client: TestClient):
    resp = client.get("/api/system/health")
    assert resp.status_code == 200
    body = resp.json()
    assert body["status"] == "ok"
    assert body["mode"] == "offline_first"


def test_unauthorized_admin_access_blocked(client: TestClient):
    assert client.get("/api/analytics/overview").status_code == 401
    assert client.get("/api/tables").status_code == 401
    kitchen_headers = _login(client, "kitchen@scanserve.local", "Kitchen@123")
    assert (
        client.get("/api/analytics/overview", headers=kitchen_headers).status_code
        == 403
    )


def test_customer_order_idempotency_and_price_snapshot(client: TestClient):
    # Resolve table 1 session
    res = client.get("/api/tables/resolve?table=1")
    assert res.status_code == 200
    session_token = res.json()["session_token"]

    # Fetch menu items
    items = client.get("/api/menu/items").json()
    available_item = next(i for i in items if i["is_available"])
    unavailable_item = next((i for i in items if not i["is_available"]), None)
    original_price = available_item["price"]

    # Place order with fixed idempotency key
    payload = {
        "table_number": 1,
        "session_token": session_token,
        "idempotency_key": "idem-test-key-0001",
        "items": [{"menu_item_id": available_item["id"], "quantity": 2, "special_instructions": "Less spicy"}],
    }
    first = client.post("/api/orders/customer", json=payload)
    assert first.status_code == 201, first.text
    order = first.json()
    assert order["duplicate"] is False
    assert order["status"] == "placed"

    # Re-submit identical order -> must NOT duplicate
    second = client.post("/api/orders/customer", json=payload)
    assert second.status_code in (200, 201)
    assert second.json()["id"] == order["id"]
    assert second.json()["duplicate"] is True

    # Change menu price as admin -> existing order snapshot must remain immutable
    admin_headers = _login(client, "admin@scanserve.local", "Admin@123")
    new_price = float(original_price) + 100.0
    edit_resp = client.put(
        f"/api/menu/items/{available_item['id']}",
        json={"price": new_price},
        headers=admin_headers,
    )
    assert edit_resp.status_code == 200

    tracked = client.get(f"/api/orders/track/code/{order['order_code']}")
    assert tracked.status_code == 200
    assert float(tracked.json()["items"][0]["unit_price_snapshot"]) == float(original_price)

    # Restore original price
    client.put(
        f"/api/menu/items/{available_item['id']}",
        json={"price": original_price},
        headers=admin_headers,
    )

    # Unavailable item rejection
    if unavailable_item:
        bad = client.post(
            "/api/orders/customer",
            json={
                "table_number": 1,
                "session_token": session_token,
                "idempotency_key": "idem-unavail-0002",
                "items": [{"menu_item_id": unavailable_item["id"], "quantity": 1}],
            },
        )
        assert bad.status_code == 409


def test_kitchen_lifecycle_and_billing(client: TestClient):
    kitchen_headers = _login(client, "kitchen@scanserve.local", "Kitchen@123")
    admin_headers = _login(client, "admin@scanserve.local", "Admin@123")

    live = client.get("/api/orders/kitchen/live", headers=kitchen_headers).json()
    placed_order = next(o for o in live if o["status"] == "placed")

    for next_status in ("accepted", "preparing", "ready", "served"):
        r = client.patch(
            f"/api/orders/{placed_order['id']}/status",
            json={"status": next_status},
            headers=kitchen_headers,
        )
        assert r.status_code == 200, r.text
        assert r.json()["status"] == next_status

    # Generate invoice and record manual cash payment
    inv_resp = client.post(
        "/api/billing/invoices/generate",
        json={"order_id": placed_order["id"]},
        headers=admin_headers,
    )
    assert inv_resp.status_code == 201, inv_resp.text
    inv = inv_resp.json()
    assert inv["payment_status"] == "unpaid"

    pay_resp = client.post(
        f"/api/billing/invoices/{inv['id']}/payments",
        json={"payment_method": "cash", "amount": inv["total_amount"]},
        headers=admin_headers,
    )
    assert pay_resp.status_code == 200, pay_resp.text
    assert pay_resp.json()["payment_status"] == "paid"

    # CSV export offline
    csv_resp = client.get("/api/billing/export-csv", headers=admin_headers)
    assert csv_resp.status_code == 200
    assert "Order Code" in csv_resp.text
