#!/data/data/com.termux/files/usr/bin/bash
# ============================================================
# ScanServe (Shree Prasad Khanaval) — Android Termux Host Setup
# Run this ONCE inside Termux on your dedicated Android host phone.
# Internet is required ONCE for installing packages; daily operation
# runs 100% offline over Wi-Fi or the phone's Mobile Hotspot.
# ============================================================

set -e
SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
cd "$SCRIPT_DIR"

echo "============================================================"
echo "  Shree Prasad Khanaval — Phone-Only Server Setup (Termux)"
echo "============================================================"

echo "[1/4] Updating Termux packages..."
pkg update -y && pkg upgrade -y
pkg install -y python libjpeg-turbo libpng freetype zlib openssl rust binutils pkg-config clang

echo "[2/4] Installing lightweight Python backend packages..."
# Uses pre-built frontend/dist/ and zero-config local SQLite DB on phone
# (or optional MariaDB if you prefer MySQL-compatible server on Termux).
pip install --upgrade pip
pip install fastapi uvicorn sqlalchemy pydantic pydantic-settings python-dotenv python-multipart PyJWT bcrypt qrcode pillow websockets

echo "[3/4] Creating phone-optimized backend/.env..."
if [ ! -f "$SCRIPT_DIR/backend/.env" ]; then
  cat > "$SCRIPT_DIR/backend/.env" <<EOF
APP_NAME=ScanServe
APP_ENV=production
HOST=0.0.0.0
PORT=8000
SERVER_LAN_IP=
DATABASE_URL=sqlite:///./scanserve_phone.db
JWT_SECRET_KEY=$(python -c "import secrets; print(secrets.token_urlsafe(32))")
JWT_ALGORITHM=HS256
ACCESS_TOKEN_EXPIRE_MINUTES=5256000
CORS_ORIGINS=*
ALLOW_LEGACY_TABLE_URL=true
AUTO_CREATE_TABLES=true
AUTO_SEED_DEMO_DATA=true
DEFAULT_ADMIN_EMAIL=admin@scanserve.local
DEFAULT_ADMIN_PASSWORD=Admin@123
DEFAULT_KITCHEN_EMAIL=kitchen@scanserve.local
DEFAULT_KITCHEN_PASSWORD=Kitchen@123
EOF
  echo "Created backend/.env configured for local SQLite storage on phone."
else
  echo "Keeping existing backend/.env untouched."
fi

echo "[4/4] Setup complete!"
echo "Next step: Run  bash phone_start_termux.sh"
echo "Remember to disable Battery Optimization for Termux in Android Settings!"
