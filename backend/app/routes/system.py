"""Offline system diagnostics, version info, Wi-Fi QR, LAN IP, backups and audit logs."""

import io
import json
import socket
import subprocess
from datetime import datetime, timezone
from fastapi import APIRouter, Depends, HTTPException
from fastapi.responses import FileResponse, StreamingResponse
from pydantic import BaseModel, Field
import qrcode
from sqlalchemy.orm import Session

from app.config import APP_VERSION, BACKUPS_DIR, FRONTEND_DIST_DIR, WIFI_CONFIG_PATH, get_settings
from app.database import get_db
from app.models import AuditLog, User
from app.security.auth import require_roles, resolve_restaurant_scope
from app.services.backup_service import create_json_snapshot, list_backups
from app.utils.network import detect_lan_ip, get_base_server_url, get_local_base_url, get_public_base_url
from app.ws_manager import ws_manager

router = APIRouter(prefix="/api/system", tags=["System & Offline Network"])


class WifiConfigUpdate(BaseModel):
    ssid: str = Field(min_length=1, max_length=64)
    password: str = Field(default="", max_length=128)
    security: str = Field(default="WPA", pattern="^(WPA|WEP|nopass)$")


def _detect_current_wifi_ssid() -> str:
    """Best-effort local read of the currently connected Wi-Fi/hotspot SSID on Windows."""
    try:
        out = subprocess.check_output(
            ["netsh", "wlan", "show", "interfaces"],
            stderr=subprocess.DEVNULL,
            timeout=2,
            text=True,
        )
        for line in out.splitlines():
            stripped = line.strip()
            if stripped.startswith("SSID") and not stripped.startswith("BSSID") and ":" in stripped:
                val = stripped.split(":", 1)[1].strip()
                if val:
                    return val
    except Exception:
        pass
    return "ShreePrasad-Hotspot"


def _load_wifi_config() -> dict:
    if WIFI_CONFIG_PATH.is_file():
        try:
            data = json.loads(WIFI_CONFIG_PATH.read_text(encoding="utf-8"))
            if isinstance(data, dict):
                return {
                    "ssid": str(data.get("ssid", "")),
                    "password": str(data.get("password", "")),
                    "security": str(data.get("security", "WPA")),
                }
        except Exception:
            pass
    return {
        "ssid": _detect_current_wifi_ssid(),
        "password": "",
        "security": "WPA",
    }


def _escape_wifi_field(val: str) -> str:
    return val.replace("\\", "\\\\").replace(";", "\\;").replace(":", "\\:").replace(",", "\\,")


@router.get("/health")
def health_check():
    settings = get_settings()
    return {
        "status": "ok",
        "app": settings.APP_NAME,
        "version": APP_VERSION,
        "tagline": "Scan. Order. Enjoy.",
        "mode": "offline_first",
        "lan_ip": detect_lan_ip(),
        "port": settings.PORT,
        "base_url": get_base_server_url(),
        "local_url": get_local_base_url(),
        "public_url": get_public_base_url(),
        "websocket_stats": ws_manager.stats(),
    }


@router.get("/version")
def get_version():
    """Return current deployed frontend & backend version so installed apps auto-update."""
    build_id = APP_VERSION
    built_at = None
    version_file = FRONTEND_DIST_DIR / "version.json"
    if version_file.is_file():
        try:
            meta = json.loads(version_file.read_text(encoding="utf-8"))
            build_id = str(meta.get("buildId", APP_VERSION))
            built_at = meta.get("builtAt")
        except Exception:
            pass
    return {
        "version": APP_VERSION,
        "build_id": build_id,
        "built_at": built_at or datetime.now(timezone.utc).isoformat(),
    }


@router.get("/wifi-config")
def get_wifi_config_public():
    """Return restaurant Wi-Fi SSID/security for customer connection instructions."""
    cfg = _load_wifi_config()
    return {
        "ssid": cfg["ssid"],
        "security": cfg["security"],
        "has_password": bool(cfg["password"]),
        "configured": WIFI_CONFIG_PATH.is_file(),
    }


@router.get("/wifi-config/admin")
def get_wifi_config_admin(
    _current_user: User = Depends(require_roles("admin", "super_admin")),
):
    return _load_wifi_config()


@router.put("/wifi-config")
def update_wifi_config(
    payload: WifiConfigUpdate,
    _current_user: User = Depends(require_roles("admin", "super_admin")),
):
    data = {
        "ssid": payload.ssid.strip(),
        "password": payload.password if payload.security != "nopass" else "",
        "security": payload.security,
    }
    WIFI_CONFIG_PATH.write_text(json.dumps(data, indent=2), encoding="utf-8")
    return data


@router.get("/wifi-qr")
def get_wifi_qr_png():
    """Generate a standard offline Wi-Fi connection QR code (WIFI:T:...;S:...;P:...;;)."""
    cfg = _load_wifi_config()
    sec = cfg["security"]
    ssid = _escape_wifi_field(cfg["ssid"])
    pwd = _escape_wifi_field(cfg["password"]) if sec != "nopass" else ""
    payload = f"WIFI:T:{sec};S:{ssid};P:{pwd};;"
    qr = qrcode.QRCode(
        version=None,
        error_correction=qrcode.constants.ERROR_CORRECT_H,
        box_size=10,
        border=2,
    )
    qr.add_data(payload)
    qr.make(fit=True)
    img = qr.make_image(fill_color="#14532D", back_color="#FFFFFF")
    buf = io.BytesIO()
    img.save(buf, format="PNG")
    buf.seek(0)
    return StreamingResponse(buf, media_type="image/png")


@router.get("/kitchen-qr")
def get_kitchen_qr_png():
    """Return a local QR code PNG pointing kitchen staff phones to /kitchen over Wi-Fi."""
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
    hostname_local = f"{socket.gethostname()}.local"
    return {
        "lan_ip": lan_ip,
        "port": settings.PORT,
        "hostname_local": hostname_local,
        "hostname_url": f"http://{hostname_local}:{settings.PORT}",
        "public_url": get_public_base_url(),
        "local_url": get_local_base_url(),
        "customer_url_example": f"{get_base_server_url()}/menu?table=1",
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
