# Phone-Only Setup Guide — Shree Prasad Khanaval (No Laptop Required)

If the restaurant does **not** have a laptop, **100% of daily operations** (Customer Menu, Kitchen Display, Owner Admin Dashboard, Tables 1–5, QR Codes, Billing & Reports) run cleanly on smartphones.

Because a local server needs **one device** to stay running inside the restaurant, choose the option that best fits your budget and reliability needs:

---

## Option 1 — Run Directly on an Android Phone via Termux *(₹0 Extra Hardware, 100% Offline)*

Use the owner's phone — or better, a spare Android phone (4 GB+ RAM) kept plugged into a charger near the counter.

1. **Install Termux** (from **F-Droid**, *not* the outdated Play Store version).
2. Copy the `ScanServe` folder (including the already-built `frontend/dist/`) onto the phone's internal storage (e.g., `~/ScanServe`).
   > Because `frontend/dist/` is already built, you **do not** need Node.js on the phone!
3. Open **Termux** and run once *(needs internet once)*:
   ```bash
   cd ~/ScanServe
   bash phone_setup_termux.sh
   ```
   This configures a lightweight local SQLite database (`scanserve_phone.db`) inside the phone — zero MySQL install hassle.
4. **Disable Battery Optimization for Termux** in Android Settings → Apps → Termux → Battery → **Unrestricted** (very important so Android doesn't stop the server).
5. **Turn ON Wi-Fi** (connected to the restaurant router) **OR** turn ON the host phone's **Mobile Hotspot** *(no mobile data/internet needed for local LAN ordering!)*.
6. Start the server anytime:
   ```bash
   bash phone_start_termux.sh
   ```
   It enables `termux-wake-lock` and prints the exact phone URLs for Customer, Kitchen, and Admin.
7. **Add Home-Screen Shortcuts** on each phone (Chrome → **⋮ → Add to Home screen**):
   - Owner's phone → `/admin` (installs as **`SP Admin`** with mobile bottom navigation bar!)
   - Kitchen staff phone(s) → `/kitchen` (installs as **`Kitchen`** with local chime sound!)
   - Print Table 1–5 QR cards from **SP Admin → Tables → QR Code → Print Card** (regenerate QR codes once after connecting to the final Wi-Fi/hotspot so the IPs match).

> **Important limitations to be honest about:**
> - **iPhones cannot** host the Python backend server in the background — only **Android** works as the Termux host (customers and staff can still use **any** Android or iPhone!).
> - Keep the Kitchen browser tab **open and unlocked** to hear instant order chimes.
> - Hotspot IP on Android is usually `192.168.43.1` or `192.168.x.1`. Whenever the host IP changes, open **SP Admin → Tables → Regenerate All QR Codes**.

---

## Option 2 — Plug-in Mini Box / Raspberry Pi *(Best Commercial 24×7 Offline Setup, No Laptop)*

- Place a small **Raspberry Pi 4/5** or low-cost Linux mini box (~₹4,000–₹7,000 one-time) plugged into the restaurant Wi-Fi router with a fixed IP (`192.168.1.100`).
- Runs MySQL/SQLite + FastAPI silently 24×7 with automatic startup on power-on.
- **No laptop, no monitor, no keyboard needed daily.**
- Customers, kitchen staff, and the owner all use **only their smartphones**.

---

## Option 3 — Cloud Server Hosting *(No Laptop, Works Anywhere — Requires Internet)*

- Deploy the exact same `ScanServe` backend + compiled `frontend/dist` + MySQL database to a small cloud VPS/host.
- Works on **Android and iPhone** with zero local hardware and permanent HTTPS QR links (never break if Wi-Fi changes!).
- **Trade-off:** Requires active internet connection (mobile data or Wi-Fi) — not offline-only.

---

## Recommended Path for Shree Prasad Khanaval

1. **Right now (Free demo & live trial):** Use **Option 1 (Android Termux)** — zero hardware cost, 100% offline.
2. **Once running daily:** Move the server onto a **Raspberry Pi / mini box (Option 2)** for hands-off 24×7 reliability while keeping everything **100% phone-only** for staff and customers.
