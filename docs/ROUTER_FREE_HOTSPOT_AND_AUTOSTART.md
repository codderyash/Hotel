# Router-Free Hotspot & Auto-Start Setup — Shree Prasad Khanaval

## Verified Hardware Finding (This Laptop)
- **Wi-Fi Adapter:** `Realtek 8852BE-VT Wireless LAN WiFi 6 PCI-E NIC`
- **Legacy `netsh wlan start hostednetwork`:** `Not supported` (`Hosted network supported: No`)
- **Recommended Router-Free Mode:** Use the **owner's Android smartphone hotspot** (no mobile data/recharge needed on customer phones!) — OR a low-cost standalone Wi-Fi router/AP with no internet plan.

> **Important honest note:** Customer phones do NOT need mobile data or internet access, **but** they must connect to the same local wireless network (hotspot or local AP) to reach the laptop server. Standard QR codes cannot connect to Wi-Fi and open a webpage in a single scan on every phone — customers scan the **Wi-Fi QR** once, tap **Stay connected / Keep Wi-Fi** if prompted *"No internet"*, then scan their **Table 1–4 QR**.

## Option A — Owner's Smartphone Hotspot (Zero Extra Hardware)
1. Turn ON **Mobile Hotspot** on the owner's phone (mobile data can be ON for owner updates or OFF — customer ordering works either way).
2. Connect the **main laptop**, **kitchen phone**, and **customer phones** to that hotspot.
3. Find the laptop's IP (`ipconfig` → IPv4 Address, currently `10.35.178.90`).
4. In **Admin → Settings → Customer Wi-Fi QR**, enter the hotspot SSID & password to download/print the Wi-Fi QR card.
5. Print **Table 1–4 QR** cards from **Admin → Tables**. *(If the laptop's IP ever changes, regenerate the 4 table QR codes once and update the gear icon in **SP Admin**.)*

## Option B — Standalone Local Wi-Fi Router (Most Stable for Daily Commercial Use)
- Any basic dual-band Wi-Fi router (~₹800–₹1,200) **without** an internet/broadband cable.
- Assign a **DHCP Reservation / Static LAN IP** to the laptop so printed Table QR codes **never** change.

## Auto-Start ScanServe When Laptop Boots (Windows 11)
1. Press `Win + R` → type `shell:startup` → Enter.
2. Create a shortcut pointing to `C:\Users\Yash\.gemini\antigravity\scratch\ScanServe\start.bat`.
3. Whenever the laptop restarts, MySQL 8.4 + FastAPI (`0.0.0.0:8000`) start automatically.
4. Keep Windows Firewall allowing **Inbound TCP port 8000** / `python.exe` (already allowed on Public profile on this laptop).
