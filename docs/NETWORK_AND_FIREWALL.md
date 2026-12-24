# Local Network, Router & Windows Firewall Configuration

ScanServe operates entirely on the restaurant's **local Wi-Fi LAN** with zero internet connection required after installation.

## 1. Check Your Server's LAN IP Address

Run in PowerShell or Command Prompt:

```powershell
ipconfig
```

Find your active **Wireless LAN adapter Wi-Fi** or **Ethernet adapter** → **IPv4 Address**, e.g.:

`192.168.1.100`

## 2. Reserve a Static LAN IP (CRITICAL for Printed QR Codes!)

Printed QR codes encode your server's IP address (for example `http://192.168.1.100:8000/menu?table=1&token=...`).

**Strongly recommended:** Configure a **DHCP Reservation** in your Wi-Fi router:
1. Open your router admin page (typically `http://192.168.1.1` or `http://192.168.0.1`).
2. Locate **LAN → DHCP Address Reservation** (name varies by TP-Link, D-Link, Netgear, Asus).
3. Bind your ScanServe server PC's MAC address (`ipconfig /all` → Physical Address) to a fixed IP like `192.168.1.100`.
4. Reboot the router once to lock in the IP.
5. In `backend\.env`, set `SERVER_LAN_IP=192.168.1.100`.
6. Open **Admin Dashboard → Tables & QR → Regenerate All QR** to refresh all PNG QR codes.

## 3. Configure Windows Defender Firewall

Allow inbound TCP port **8000** on the **Private** (restaurant Wi-Fi) network profile only:

Run **PowerShell as Administrator**:

```powershell
New-NetFirewallRule -DisplayName "ScanServe Local Web Server (Port 8000)" `
  -Direction Inbound `
  -LocalPort 8000 `
  -Protocol TCP `
  -Action Allow `
  -Profile Private
```

Also make sure Windows marks the restaurant Wi-Fi network as **Private** (Settings → Network & internet → Wi-Fi → *Your Restaurant Wi-Fi* → Network profile type → **Private**).

> **Security Tip:** Do **not** expose port `8000` to `Public` Wi-Fi profiles or port-forward it on the router. Keep MySQL (`3306`) bound to `127.0.0.1` only.

## 4. Router Settings for Reliable Offline Operation

- **Disable AP / Client Isolation**: Many guest Wi-Fi networks block phone-to-PC traffic. Ensure customer phones can reach the server PC on the same LAN subnet.
- **No Internet Required**: Even if the WAN/fiber cable is unplugged from the router, Wi-Fi stays active and local LAN traffic between phones, kitchen tablets, and the server works normally.
- **Network Segmentation (Recommended)**: Create a dedicated VLAN or staff SSID for kitchen tablets and the admin POS PC where your router supports it.
- **Phone Behavior Note**: On Android/iPhone connected to a Wi-Fi network without internet, a prompt may ask *"Wi-Fi has no internet access — stay connected?"* → tap **Keep / Stay Connected**.

## 5. Regenerating QR Codes If IP Changes

If you ever move to a new router or subnet:
1. Update `SERVER_LAN_IP` in `backend\.env` (or leave blank to auto-detect).
2. Restart `start.bat`.
3. Log into `/admin` → **Tables & QR** → click **Regenerate All QR**.
4. Re-download and print the updated PNG cards from `qr_codes\`.
