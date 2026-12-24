# Offline & End-to-End Testing Checklist

Use this checklist to verify ScanServe in the restaurant environment before going live.

## Automated Backend API Tests
Run from `ScanServe/`:
```powershell
backend\venv\Scripts\pytest.exe backend\tests\test_api.py -v
```
Covers: health diagnostics, JWT/RBAC 401 & 403 protection, duplicate-order idempotency, unavailable item HTTP 409 rejection, immutable price snapshots after menu price edits, kitchen status transitions, invoice generation, manual cash payment recording, and offline CSV sales export.

## Manual Real-Device Verification
| # | Scenario | Expected Result | Status |
|---|---|---|---|
| 1 | Scan Table 1 QR with Android native camera | Opens `http://<LAN_IP>:8000/menu?table=1&token=...` without app | ☐ Pending |
| 2 | Scan Table 2 QR with iPhone native camera | Opens Table 2 menu cleanly | ☐ Pending |
| 3 | Unplug router internet cable (keep Wi-Fi powered on) | Phones remain connected to LAN & browse full menu + local SVG/images | ☐ Pending |
| 4 | Connect 3+ phones on different tables simultaneously | Orders isolate cleanly per table session | ☐ Pending |
| 5 | Place an order offline | Order appears immediately on `/kitchen` via WebSocket + sound chime | ☐ Pending |
| 6 | Double-tap "Confirm & Place Order" quickly | Idempotency key prevents duplicate order creation | ☐ Pending |
| 7 | Try ordering an unavailable item (e.g., Malabar Prawn Curry) | Marked "Sold Out" in UI; API rejects with HTTP 409 if submitted | ☐ Pending |
| 8 | Kitchen updates: Accept → Preparing → Ready → Served | Customer screen updates live without page refresh | ☐ Pending |
| 9 | Edit a menu item's price in Admin | Existing orders retain original `unit_price_snapshot` | ☐ Pending |
| 10 | Disconnect Wi-Fi on customer phone, then reconnect | Reconnects WebSocket automatically and refreshes order status | ☐ Pending |
| 11 | Stop and restart `start.bat` | All orders, invoices & table sessions persist in MySQL | ☐ Pending |
| 12 | Call Waiter & Request Bill buttons | Instant alert banner on `/kitchen` and `/admin` → Waiter Alerts | ☐ Pending |
| 13 | Generate bill, record Cash / manual UPI payment, export CSV | Printable tax invoice displays accurate totals; CSV downloads offline | ☐ Pending |
| 14 | Access `/api/analytics/overview` without token or with Kitchen token | Returns HTTP 401 / 403 | ☐ Pending |
