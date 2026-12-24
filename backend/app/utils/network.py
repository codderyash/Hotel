"""Offline LAN & optional public HTTPS URL detection helpers for QR generation."""

import ipaddress
import socket
from typing import List

from app.config import BASE_DIR, get_settings

TUNNEL_URL_FILE = BASE_DIR / "public_tunnel_url.txt"


def detect_lan_ip() -> str:
    """Detect the server's primary local network IPv4 address without internet access."""
    settings = get_settings()
    if settings.SERVER_LAN_IP.strip():
        return settings.SERVER_LAN_IP.strip()

    candidates: List[str] = []

    for probe in ("192.168.1.1", "10.0.0.1", "172.16.0.1", "192.168.0.1"):
        try:
            sock = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
            sock.settimeout(0.2)
            sock.connect((probe, 80))
            ip = sock.getsockname()[0]
            sock.close()
            if ip and not ip.startswith("127."):
                candidates.append(ip)
        except OSError:
            continue

    try:
        hostname = socket.gethostname()
        for info in socket.getaddrinfo(hostname, None, socket.AF_INET):
            ip = info[4][0]
            if ip and not ip.startswith("127.") and ip not in candidates:
                candidates.append(ip)
    except OSError:
        pass

    for prefix in ("192.168.", "10.", "172."):
        for ip in candidates:
            if ip.startswith(prefix):
                try:
                    if ipaddress.ip_address(ip).is_private:
                        return ip
                except ValueError:
                    continue

    return candidates[0] if candidates else "127.0.0.1"


def get_public_base_url() -> str | None:
    """Return configured or active tunnel public HTTPS base URL if available."""
    settings = get_settings()
    if settings.PUBLIC_BASE_URL.strip():
        return settings.PUBLIC_BASE_URL.strip().rstrip("/")
    if TUNNEL_URL_FILE.is_file():
        try:
            val = TUNNEL_URL_FILE.read_text(encoding="utf-8").strip().rstrip("/")
            if val.startswith("https://") or val.startswith("http://"):
                return val
        except Exception:
            pass
    return None


def get_local_base_url() -> str:
    """Return the local Wi-Fi/hotspot LAN URL (works 100% offline)."""
    settings = get_settings()
    return f"http://{detect_lan_ip()}:{settings.PORT}"


def get_base_server_url() -> str:
    """Prefer public HTTPS URL for QR codes (works on customer mobile data), else local LAN URL."""
    pub = get_public_base_url()
    if pub:
        return pub
    return get_local_base_url()
