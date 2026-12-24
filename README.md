# ScanServe — Offline-First Smart Restaurant Ordering System

> **Scan. Order. Enjoy.**

ScanServe is a complete, commercial-ready, **offline-first** smart restaurant ordering system designed to run over a restaurant's local Wi-Fi network using a locally hosted **FastAPI + MySQL** backend and a compiled **React + TypeScript + Tailwind CSS** frontend.

Customers simply scan a table QR code using their phone's native camera — **no app download, no login, and no internet connection required.**

---

## Key Capabilities

- **100% Offline-First Core**: Zero external CDNs, zero Google Fonts fetches, zero cloud APIs. All fonts (`@fontsource/plus-jakarta-sans`), icons (`lucide-react`), charts (`recharts`), food images (`uploads/menu/`), QR standees (`qr_codes/`), and kitchen notification sounds (Web Audio API) run locally.
- **Customer Ordering Panel (`/menu?table=1`)**: Mobile-first design, auto table identification, category chips, search, Veg/Non-Veg filter, sold-out indicators, sticky cart with cooking instructions, backend-verified tax/discount calculation, duplicate-order idempotency protection, live order tracking, **Call Waiter**, **Request Bill**, and dining feedback.
- **Kitchen Display System (`/kitchen`)**: High-contrast 4-column board (*New*, *Preparing*, *Ready / Served*, *Completed Today*), elapsed timers, delayed-order highlight, offline chime sound alert, accept/reject workflow, waiter alert bar, full-screen mode, WebSockets with auto-reconnect + polling fallback.
- **Restaurant Admin Dashboard (`/admin`)**: JWT + RBAC authentication, revenue & order KPIs, daily/weekly/monthly Recharts sales graphs, best-sellers, Menu CRUD with local image upload, Table & QR standee PNG generator/downloader/printer, session reset, manual walk-in ordering, tax invoice printing, manual Cash/UPI/Card payment recording (never falsely auto-confirms online payments), offline CSV export, settings, local JSON backups, and audit logs.
- **SaaS-Ready Multi-Restaurant Architecture**: Normalized 16-table MySQL schema (`scanserve`) with `restaurant_id` isolation, `subscriptions`, and a Super Admin module (`/admin` → **Super Admin SaaS** when signed in as `super_admin`). Local restaurant operations never depend on online subscription checks.

---

## Tech Stack

- **Frontend**: React 18, TypeScript, Tailwind CSS, Vite, Recharts, Lucide React, `@fontsource/plus-jakarta-sans`
- **Backend**: Python FastAPI, SQLAlchemy 2.0, Pydantic v2, PyMySQL, WebSockets, PyJWT, bcrypt, python-qrcode + Pillow
- **Database**: MySQL 8.0+ (`scanserve`)
- **Deployment**: Windows 11 local server connected to the restaurant's Wi-Fi router

---

## Project Structure

```text
ScanServe/
├── backend/
│   ├── app/
│   │   ├── main.py              # FastAPI app, WebSockets & SPA serving
│   │   ├── config.py            # Environment settings & asset paths
│   │   ├── database.py          # SQLAlchemy engine & sessions
│   │   ├── ws_manager.py        # Local WebSocket room manager
│   │   ├── models/              # 16 normalized ORM models
│   │   ├── schemas/             # Pydantic v2 validation schemas
│   │   ├── routes/              # REST API routers
│   │   ├── services/            # Orders, billing, QR, analytics, seed, backup
│   │   ├── security/            # bcrypt + JWT + RBAC
│   │   └── utils/               # Offline LAN IP detection & audit log
│   ├── tests/test_api.py        # Automated pytest suite
│   ├── requirements.txt
│   └── .env.example
├── frontend/
│   └── src/
│       ├── customer/            # Mobile-first QR ordering UI
│       ├── kitchen/             # Real-time KDS board
│       ├── admin/               # Dashboard, Menu, Tables, Orders, Billing, Settings, SaaS
│       ├── components/          # BrandLogo, VegBadge, StatusBadge, Modal, Toast
│       └── services/            # API client, reconnecting WebSocket, Web Audio chime
├── database/
│   ├── schema.sql               # Full MySQL 8.0+ schema (16 tables)
│   └── seed.sql                 # Sample restaurant, 10 tables, 6 categories, 18 dishes
├── qr_codes/                    # Auto-generated PNG QR standees (table_1.png ... table_10.png)
├── uploads/menu/                # 18 locally stored dish SVGs + uploaded food images
├── backups/                     # Offline JSON & mysqldump backups
├── docs/                        # Installation, Network/Firewall, Backup & Testing docs
├── setup.bat                    # One-time Windows setup wizard
└── start.bat                    # One-click local LAN server launcher
```

---

## Quick Start (Windows 11)

1. Ensure **Python 3.12+**, **Node.js LTS**, and **MySQL 8.0+** are installed.
2. Import the database schema:
   ```powershell
   mysql -u root -p < database\schema.sql
   ```
3. Run **`setup.bat`** to install dependencies and build the React frontend.
4. Edit **`backend\.env`** with your MySQL password and optional static `SERVER_LAN_IP`.
5. Run **`start.bat`**.
6. Open on any device connected to your Wi-Fi:
   - Customer Menu: `http://<LAN_IP>:8000/menu?table=1`
   - Kitchen Display: `http://<LAN_IP>:8000/kitchen`
   - Admin Dashboard: `http://<LAN_IP>:8000/admin`
   - Swagger API Docs: `http://<LAN_IP>:8000/docs`

See detailed guides in [`docs/`](docs/):
- [Windows 11 Installation Guide](docs/INSTALLATION_WINDOWS.md)
- [Local Network, Router & Firewall Guide](docs/NETWORK_AND_FIREWALL.md)
- [Backup & Restoration Guide](docs/BACKUP_AND_RESTORE.md)
- [Offline Testing Checklist](docs/TESTING_CHECKLIST.md)

---

## Default Demo Credentials

| Role | Email | Password |
|---|---|---|
| Restaurant Admin | `admin@scanserve.local` | `Admin@123` |
| Kitchen Staff | `kitchen@scanserve.local` | `Kitchen@123` |
| Super Admin | `superadmin@scanserve.local` | `SuperAdmin@123` |

> Change all default passwords and `JWT_SECRET_KEY` in `backend\.env` before deploying to a live restaurant.

---

## Future Roadmap

- **Phase 7 (SaaS Cloud Sync)**: Optional cloud dashboard sync for multi-branch restaurant chains without blocking offline dining operations.
- **Phase 8 (Optional Local AI)**: Lightweight on-device recommendation pairings, demand forecasting, feedback sentiment analysis, multilingual menus, and voice-based ordering.
