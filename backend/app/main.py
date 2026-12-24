"""ScanServe – Offline-First Smart Restaurant Ordering System (FastAPI entry point)."""

from contextlib import asynccontextmanager
import logging
import mimetypes
from pathlib import Path

mimetypes.add_type("application/vnd.android.package-archive", ".apk")

from fastapi import FastAPI, Query, WebSocket, WebSocketDisconnect
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, JSONResponse
from fastapi.staticfiles import StaticFiles

from app.config import (
    FRONTEND_DIST_DIR,
    QR_CODES_DIR,
    UPLOADS_DIR,
    ensure_runtime_directories,
    get_settings,
)
from app.database import Base, SessionLocal, engine
from app.routes import (
    analytics,
    auth,
    billing,
    feedback,
    menu,
    orders,
    restaurant,
    system,
    tables,
    waiter_requests,
)
from app.services.seed_service import seed_initial_data
from app.utils.network import get_base_server_url
from app.ws_manager import ws_manager

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s [%(levelname)s] %(name)s: %(message)s",
)
logger = logging.getLogger("scanserve")

settings = get_settings()


@asynccontextmanager
async def lifespan(_app: FastAPI):
    ensure_runtime_directories()
    if settings.AUTO_CREATE_TABLES:
        Base.metadata.create_all(bind=engine)
        logger.info("Database schema verified.")
    if settings.AUTO_SEED_DEMO_DATA:
        db = SessionLocal()
        try:
            seed_initial_data(db)
        except Exception as exc:
            logger.exception("Error during initial seed: %s", exc)
        finally:
            db.close()

    base = get_base_server_url()
    logger.info("ScanServe started (offline-first). Local URL: %s", base)
    logger.info("  Customer Menu:   %s/menu?table=1", base)
    logger.info("  Kitchen Display: %s/kitchen", base)
    logger.info("  Admin Dashboard: %s/admin", base)
    logger.info("  Swagger API:     %s/docs", base)
    yield
    logger.info("ScanServe shutting down.")


app = FastAPI(
    title="ScanServe API",
    description=(
        "Offline-First Smart Restaurant Ordering System — Scan. Order. Enjoy. "
        "Operates completely over local Wi-Fi with MySQL persistence and WebSockets."
    ),
    version="1.0.0",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origin_list,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Register REST API routers
app.include_router(auth.router)
app.include_router(restaurant.router)
app.include_router(menu.router)
app.include_router(tables.router)
app.include_router(orders.router)
app.include_router(billing.router)
app.include_router(waiter_requests.router)
app.include_router(analytics.router)
app.include_router(feedback.router)
app.include_router(system.router)


# ============================================================
# Local WebSocket Endpoints (real-time order updates, zero cloud)
# ============================================================


@app.websocket("/ws/kitchen")
async def ws_kitchen(
    websocket: WebSocket,
    token: str | None = Query(default=None),
    device: str | None = Query(default=None),
):
    """Real-time kitchen WebSocket supporting multiple staff phones & future Android app.

    When `token` is supplied, validates JWT and requires kitchen/admin/staff/super_admin role.
    """
    user_name: str | None = None
    if token:
        from app.security.auth import decode_access_token
        try:
            payload = decode_access_token(token)
            role = str(payload.get("role") or "")
            if role not in ("kitchen", "admin", "staff", "super_admin"):
                await websocket.close(code=1008)
                return
            user_name = str(payload.get("email") or role)
        except Exception:
            await websocket.close(code=1008)
            return

    await ws_manager.connect_kitchen(
        websocket,
        device_label=device or user_name or "kitchen-phone",
        user_name=user_name,
    )
    try:
        while True:
            msg = await websocket.receive_text()
            if msg == "ping":
                await websocket.send_text('{"event":"pong"}')
    except WebSocketDisconnect:
        await ws_manager.disconnect_kitchen(websocket)
    except Exception:
        await ws_manager.disconnect_kitchen(websocket)


@app.websocket("/ws/admin")
async def ws_admin(websocket: WebSocket):
    await ws_manager.connect_admin(websocket)
    try:
        while True:
            msg = await websocket.receive_text()
            if msg == "ping":
                await websocket.send_text('{"event":"pong"}')
    except WebSocketDisconnect:
        await ws_manager.disconnect_admin(websocket)
    except Exception:
        await ws_manager.disconnect_admin(websocket)


@app.websocket("/ws/customer/{session_token}")
async def ws_customer(
    websocket: WebSocket,
    session_token: str,
    table: int | None = Query(default=None),
):
    await ws_manager.connect_customer(websocket, session_token, table_number=table)
    try:
        while True:
            msg = await websocket.receive_text()
            if msg == "ping":
                await websocket.send_text('{"event":"pong"}')
    except WebSocketDisconnect:
        await ws_manager.disconnect_customer(
            websocket, session_token, table_number=table
        )
    except Exception:
        await ws_manager.disconnect_customer(
            websocket, session_token, table_number=table
        )


# Mount local static asset folders (no external CDNs)
ensure_runtime_directories()


@app.get("/uploads/SP-Owner.apk", include_in_schema=False)
def download_owner_apk():
    """Serve the Owner Android APK with proper Android package MIME type."""
    apk_path = UPLOADS_DIR / "SP-Owner.apk"
    if not apk_path.is_file():
        return JSONResponse(status_code=404, content={"detail": "APK not found"})
    return FileResponse(
        str(apk_path),
        media_type="application/vnd.android.package-archive",
        filename="SP-Owner.apk",
    )


app.mount("/uploads", StaticFiles(directory=str(UPLOADS_DIR)), name="uploads")
app.mount("/qr_codes", StaticFiles(directory=str(QR_CODES_DIR)), name="qr_codes")

# Mount compiled React SPA assets if frontend/dist exists
assets_dir = FRONTEND_DIST_DIR / "assets"
if assets_dir.exists():
    app.mount("/assets", StaticFiles(directory=str(assets_dir)), name="assets")


@app.get("/{full_path:path}", include_in_schema=False)
def serve_spa(full_path: str):
    """Serve compiled React frontend with SPA fallback for /menu, /kitchen, /admin."""
    if full_path.startswith(("api/", "ws/", "uploads/", "qr_codes/")):
        return JSONResponse(status_code=404, content={"detail": "Not found"})

    dist_index = FRONTEND_DIST_DIR / "index.html"
    if not dist_index.exists():
        return JSONResponse(
            status_code=200,
            content={
                "app": "ScanServe Backend Running",
                "tagline": "Scan. Order. Enjoy.",
                "note": "Frontend build not found in frontend/dist. Run 'npm run build' inside frontend/.",
                "api_docs": "/docs",
                "base_url": get_base_server_url(),
            },
        )

    candidate = (FRONTEND_DIST_DIR / full_path).resolve()
    if (
        full_path
        and str(candidate).startswith(str(FRONTEND_DIST_DIR.resolve()))
        and candidate.is_file()
    ):
        return FileResponse(str(candidate))
    return FileResponse(str(dist_index))
