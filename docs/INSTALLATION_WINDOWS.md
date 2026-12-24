# Windows 11 Installation Guide — ScanServe

Follow these steps once (internet is required **only** during initial package installation; normal restaurant operation is 100% offline over local Wi-Fi).

## 1. Install Prerequisites

Using **winget** (in PowerShell) or official installers:

```powershell
winget install -e --id Python.Python.3.12
winget install -e --id OpenJS.NodeJS.LTS
winget install -e --id Oracle.MySQL
```

Restart your terminal / VS Code after installation, then verify:

```powershell
python --version
node --version
npm --version
mysql --version
```

> **Note:** During MySQL installation, choose **Development Computer** or **Server Computer**, note your `root` password, and keep MySQL running as a Windows Service (`MySQL80`).

## 2. Create the `scanserve` Database

Open MySQL Workbench or Command Prompt (do **not** change existing passwords or delete other databases):

```powershell
mysql -u root -p < database\schema.sql
```

Optional (reference sample data; note that the backend also seeds safely & idempotently on first launch):

```powershell
mysql -u root -p < database\seed.sql
```

## 3. Run One-Click Setup

Double-click **`setup.bat`** in the `ScanServe/` root folder. It will:
1. Create `backend\venv`
2. Install all FastAPI / SQLAlchemy / PyMySQL / QRCode dependencies
3. Copy `backend\.env.example` → `backend\.env`
4. Run `npm install` & `npm run build` to compile the React frontend into `frontend\dist`

## 4. Configure `backend\.env`

Open `backend\.env` in VS Code and update:

```env
DATABASE_URL=mysql+pymysql://root:YOUR_MYSQL_PASSWORD@127.0.0.1:3306/scanserve?charset=utf8mb4
JWT_SECRET_KEY=replace-with-a-random-64-character-secret
SERVER_LAN_IP=
```

- Leave `SERVER_LAN_IP=` blank to auto-detect your Wi-Fi/Ethernet IPv4 address, **or** set it to your reserved static LAN IP (e.g., `192.168.1.100`) so generated QR codes always use that exact address.

## 5. Start ScanServe

Double-click **`start.bat`**. On first launch it will:
- Verify all 16 tables in MySQL
- Create default staff accounts (Admin, Kitchen, Super Admin)
- Seed demo restaurant menu & 10 tables
- Generate 10 print-ready PNG QR standees in `qr_codes\`
- Serve Customer Menu, Kitchen Display, Admin Dashboard & Swagger API on port `8000`

### Default Demo Accounts (Change passwords in production!)
| Role | Email | Password |
|---|---|---|
| Restaurant Admin | `admin@scanserve.local` | `Admin@123` |
| Kitchen Staff | `kitchen@scanserve.local` | `Kitchen@123` |
| Super Admin | `superadmin@scanserve.local` | `SuperAdmin@123` |
