"""Offline system diagnostics, LAN IP info, backups and audit logs."""

from fastapi import APIRouter, Depends, HTTPException
from fastapi.responses import FileResponse
from sqlalchemy.orm import Session

from app.config import BACKUPS_DIR, get_settings
from app.database import get_db
from app.models import AuditLog, User
from app.security.auth import require_roles, resolve_restaurant_scope
from app.services.backup_service import create_json_snapshot, list_backups
from app.utils.network import detect_lan_ip, get_base_server_url
from app.ws_manager import ws_manager

router = APIRouter(prefix="/api/system", tags=["System & Offline Network"])


@router.get("/health")
def health_check():
    settings = get_settings()
    return {
        "status": "ok",
        "app": settings.APP_NAME,
        "tagline": "Scan. Order. Enjoy.",
        "mode": "offline_first",
        "lan_ip": detect_lan_ip(),
        "port": settings.PORT,
        "base_url": get_base_server_url(),
        "websocket_stats": ws_manager.stats(),
    }


@router.get("/kitchen-qr")
def get_kitchen_qr_png():
    """Return a local QR code PNG pointing kitchen staff phones to /kitchen over Wi-Fi."""
    import io
    import qrcode
    from fastapi.responses import StreamingResponse

    url = f"{get_base_server_url().rstrip('/')}/kitchen"
    qr = qrcode.QRCode(
        version=None,
        error_correction=qrcode.constants.ERROR_CORRECT_H,
        box_size=10,
        border=2,
    )
    qr.add_data(url)
    qr.make(fit=True)
    img = qr.make_image(fill_color="#14532D", back_color="#FFFFFF")
    buf = io.BytesIO()
    img.save(buf, format="PNG")
    buf.seek(0)
    return StreamingResponse(buf, media_type="image/png")


@router.get("/network-info")
def network_info(
    _current_user: User = Depends(require_roles("admin", "super_admin")),
):
    settings = get_settings()
    lan_ip = detect_lan_ip()
    return {
        "lan_ip": lan_ip,
        "port": settings.PORT,
        "customer_url_example": f"http://{lan_ip}:{settings.PORT}/menu?table=1",
        "kitchen_url": f"http://{lan_ip}:{settings.PORT}/kitchen",
        "kitchen_ws_url": f"ws://{lan_ip}:{settings.PORT}/ws/kitchen",
        "admin_url": f"http://{lan_ip}:{settings.PORT}/admin",
        "api_docs_url": f"http://{lan_ip}:{settings.PORT}/docs",
        "configured_override": settings.SERVER_LAN_IP or None,
    }


@router.get("/backups")
def get_backups(
    _current_user: User = Depends(require_roles("admin", "super_admin")),
):
    return list_backups()


@router.post("/backups/create")
def trigger_backup(
    current_user: User = Depends(require_roles("admin", "super_admin")),
    db: Session = Depends(get_db),
):
    rest_id = resolve_restaurant_scope(current_user)
    return create_json_snapshot(db, rest_id)


@router.get("/backups/download/{filename}")
def download_backup(
    filename: str,
    _current_user: User = Depends(require_roles("admin", "super_admin")),
):
    safe_name = filename.replace("..", "").replace("/", "").replace("\\", "")
    path = BACKUPS_DIR / safe_name
    if not path.exists() or not path.is_file():
        raise HTTPException(status_code=404, detail="Backup file not found.")
    return FileResponse(path=str(path), filename=safe_name)


@router.get("/audit-logs")
def get_audit_logs(
    current_user: User = Depends(require_roles("admin", "super_admin")),
    db: Session = Depends(get_db),
):
    rest_id = resolve_restaurant_scope(current_user)
    query = db.query(AuditLog)
    if current_user.role.name != "super_admin":
        query = query.filter(AuditLog.restaurant_id == rest_id)
    logs = query.order_by(AuditLog.created_at.desc()).limit(100).all()
    return [
        {
            "id": l.id,
            "actor_role": l.actor_role,
            "action": l.action,
            "entity_type": l.entity_type,
            "entity_id": l.entity_id,
            "details": l.details_json,
            "ip_address": l.ip_address,
            "created_at": l.created_at,
        }
        for l in logs
    ]
