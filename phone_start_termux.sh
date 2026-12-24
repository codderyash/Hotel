#!/data/data/com.termux/files/usr/bin/bash
# ============================================================
# ScanServe (Shree Prasad Khanaval) — Start Server on Android Phone
# Run inside Termux:  bash phone_start_termux.sh
# ============================================================

SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
cd "$SCRIPT_DIR/backend"

# Prevent Android CPU from sleeping while the server is running
if command -v termux-wake-lock >/dev/null 2>&1; then
  termux-wake-lock
  echo "[OK] Wake lock enabled (keeps server active)."
fi

# Detect local Wi-Fi or Hotspot IP (no internet needed)
LAN_IP="$(python -c "
import socket
for probe in ('192.168.43.1', '192.168.1.1', '192.168.0.1', '10.0.0.1'):
    try:
        s = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
        s.settimeout(0.2)
        s.connect((probe, 80))
        ip = s.getsockname()[0]
        s.close()
        if ip and not ip.startswith('127.'):
            print(ip); raise SystemExit
    except OSError:
        pass
print('127.0.0.1')
")"

echo "============================================================"
echo "  Shree Prasad Khanaval — Phone Server Running (OFFLINE)"
echo "============================================================"
echo "  Owner Admin (this phone) : http://localhost:8000/admin"
echo "  Owner Admin (other phone): http://$LAN_IP:8000/admin"
echo "  Kitchen Display (phones) : http://$LAN_IP:8000/kitchen"
echo "  Customer Menu (Table 1)  : http://$LAN_IP:8000/menu?table=1"
echo "  Table 1-5 QR Cards       : http://$LAN_IP:8000/qr_codes/table_1.png"
echo "============================================================"
echo "Keep Termux running (minimized is fine). Press Ctrl+C to stop."
echo ""

python -m uvicorn app.main:app --host 0.0.0.0 --port 8000
