# Database Backup & Restoration Guide

## 1. Quick In-App JSON Snapshot (Offline)

1. Sign into **Admin Dashboard → Settings & LAN**.
2. Click **Backup Now** under **Local Backups**.
3. A timestamped JSON snapshot is saved to `ScanServe\backups\scanserve_backup_<id>_<timestamp>.json` and can be downloaded immediately.

## 2. Full MySQL SQL Dump (`mysqldump`)

For complete database backup (all 16 tables including users, roles, audit logs, orders & invoices):

```powershell
$stamp = Get-Date -Format "yyyyMMdd_HHmmss"
mysqldump -u root -p --single-transaction --routines --triggers scanserve > "backups\scanserve_full_$stamp.sql"
```

Store copies on an external USB drive daily after closing.

## 3. Restoring from a MySQL Dump

> **Warning:** Restoring replaces existing table contents in `scanserve`. Always verify the backup file before restoring.

```powershell
mysql -u root -p -e "CREATE DATABASE IF NOT EXISTS scanserve CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;"
mysql -u root -p scanserve < "backups\scanserve_full_YYYYMMDD_HHMMSS.sql"
```

Restart `start.bat` after restoration and verify `/admin` → **Orders** and **Billing & Sales**.
