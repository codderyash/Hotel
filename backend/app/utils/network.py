"""Offline LAN IP detection helpers for QR code URL generation."""

import ipaddress
import socket
from typing import List

from app.config import get_settings


def detect_lan_ip() -> str:
    """Detect the server's primary local network IPv4 address without internet access.

    Uses a non-routed UDP socket connect against a private LAN probe address,
    falling back to hostname lookup so it works even with zero internet access.
    """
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

    # Prefer RFC1918 private LAN addresses (192.168.x.x > 10.x.x.x > 172.16-31.x.x)
    for prefix in ("192.168.", "10.", "172."):
        for ip in candidates:
            if ip.startswith(prefix):
                try:
                    if ipaddress.ip_address(ip).is_private:
                        return ip
                except ValueError:
                    continue

    return candidates[0] if candidates else "127.0.0.1"


def get_base_server_url() -> str:
    """Return the LAN base URL used in generated QR codes."""
    settings = get_settings()
    host = detect_lan_ip()
    return f"http://{host}:{settings.PORT}"
