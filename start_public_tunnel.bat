@echo off
title ScanServe - Public HTTPS Tunnel (4G/5G Customer QR)
echo Starting Cloudflare Tunnel for http://127.0.0.1:8000 ...
echo Keep this window open while customers scan QR codes using mobile data.
"C:\Users\Yash\.gemini\antigravity\scratch\tunnel-tools\cloudflared.exe" tunnel --url http://127.0.0.1:8000 --no-autoupdate
pause
