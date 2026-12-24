# SP Admin — Native Android App (`com.shreeprasad.admin`)

A standalone, **admin-only** native Android app for **Shree Prasad Khanaval (श्री प्रसाद खानावळ)**.

- **NOT Chrome** — installs as a real Android app with your unified logo (`SP Admin`).
- **Locked strictly to `/admin`** — blocks customer/kitchen routes inside the app; only authenticated Admin/Staff accounts can access orders, tables 1–5, menu, bills, and reports.
- **Native Android Order Notifications** — `OrderAlertService` maintains a local Wi-Fi WebSocket connection to `/ws/admin` and triggers real Android system notifications + custom chime (`res/raw/new_order.wav`) + vibration (zero internet, zero Firebase!).
- **Image Upload Support** — upload logo & dish photos directly from the phone gallery.
- **Configurable Local Server IP** — defaults to `http://10.35.178.90:8000`; tap **Change Server IP** on the connection screen anytime if your Wi-Fi IP changes.

## Option A — Build `.apk` in Android Studio (Easiest Local Build)
1. Install **Android Studio** on any PC.
2. Choose **Open** → select `ScanServe\admin-android-app`.
3. Wait for Gradle Sync to finish (internet needed once).
4. Click **Build → Build Bundle(s) / APK(s) → Build APK(s)**.
5. Copy `app\build\outputs\apk\debug\app-debug.apk` to the owner's phone and install it!

## Option B — Build `.apk` Automatically via GitHub Actions (No Android Studio Needed)
1. Push the `ScanServe` repository to GitHub (private repo recommended).
2. Open the **Actions** tab → run **Build SP Admin Android APK**.
3. Download **`SP-Admin-APK`** (`app-debug.apk`) directly onto the owner's phone and install it!

## Optional — Host the `.apk` Locally on ScanServe
Once built, copy `app-debug.apk` to `ScanServe\uploads\SP-Admin.apk` so staff can download it right over Wi-Fi at:
`http://<LAN_IP>:8000/uploads/SP-Admin.apk`
