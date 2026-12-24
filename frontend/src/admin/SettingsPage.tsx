import React, { useCallback, useEffect, useState } from "react";
import {
  Wifi,
  Database,
  Save,
  Download,
  Upload,
  Volume2,
  ShieldCheck,
  RefreshCw,
  Trash2,
  Play,
  QrCode,
} from "lucide-react";
import type { Restaurant } from "../types";
import { apiRequest, downloadWithAuth, formatDateTime } from "../services/api";
import {
  getRepeatIntervalSeconds,
  getSoundVolume,
  playTestVoiceAnnouncement,
  setRepeatIntervalSeconds,
  setSoundEnabled,
  setSoundVolume,
  useSoundAlertState,
} from "../services/sound";
import {
  applySafeUpdate,
  fetchDeployedVersion,
  getKnownBuildId,
  type AppVersionInfo,
} from "../services/autoUpdate";
import { useI18n } from "../i18n";

interface SettingsPageProps {
  restaurant: Restaurant;
  onUpdated: (r: Restaurant) => void;
  onToast: (type: "success" | "error" | "info", msg: string) => void;
}

interface NetworkInfo {
  lan_ip: string;
  port: number;
  customer_url_example: string;
  kitchen_url: string;
  admin_url: string;
  api_docs_url: string;
}

interface BackupFile {
  filename: string;
  size_bytes: number;
  modified_at: string;
}

interface WifiConfig {
  ssid: string;
  password: string;
  security: "WPA" | "WEP" | "nopass";
}

interface TrustedDeviceItem {
  id: number;
  user_email: string | null;
  user_name: string | null;
  role: string | null;
  device_name: string;
  ip_address: string | null;
  last_seen_at: string;
  is_current: boolean;
}

export const SettingsPage: React.FC<SettingsPageProps> = ({
  restaurant,
  onUpdated,
  onToast,
}) => {
  const { t, lang } = useI18n();
  const soundState = useSoundAlertState();
  const [volume, setVolume] = useState<number>(() => Math.round(getSoundVolume() * 100));
  const [repeatSec, setRepeatSec] = useState<number>(() => getRepeatIntervalSeconds());

  const [form, setForm] = useState({
    name: restaurant.name,
    tagline: restaurant.tagline,
    address: restaurant.address || "",
    phone: restaurant.phone || "",
    gst_number: restaurant.gst_number || "",
    tax_name: restaurant.tax_name,
    tax_rate: String(restaurant.tax_rate),
    upi_id: restaurant.upi_id || "",
    delayed_order_minutes: restaurant.delayed_order_minutes,
    allow_legacy_table_url: restaurant.allow_legacy_table_url,
    accept_orders: restaurant.accept_orders,
  });
  const [net, setNet] = useState<NetworkInfo | null>(null);
  const [backups, setBackups] = useState<BackupFile[]>([]);
  const [devices, setDevices] = useState<TrustedDeviceItem[]>([]);
  const [wifiCfg, setWifiCfg] = useState<WifiConfig>({
    ssid: "ShreePrasad-Guest",
    password: "",
    security: "WPA",
  });
  const [wifiQrNonce, setWifiQrNonce] = useState(0);
  const [versionInfo, setVersionInfo] = useState<AppVersionInfo | null>(null);
  const [checkingUpdate, setCheckingUpdate] = useState(false);
  const [uploadingLogo, setUploadingLogo] = useState(false);

  const handleUploadLogo = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingLogo(true);
    try {
      const fd = new FormData();
      fd.append("file", file);
      const updated = await apiRequest<Restaurant>("/api/restaurant/logo", {
        method: "POST",
        body: fd,
      });
      onUpdated(updated);
      onToast("success", "Restaurant logo uploaded and saved locally!");
    } catch (err) {
      onToast("error", err instanceof Error ? err.message : "Logo upload failed.");
    } finally {
      setUploadingLogo(false);
    }
  };

  const loadMeta = useCallback(async () => {
    const [n, b, d, w, v] = await Promise.all([
      apiRequest<NetworkInfo>("/api/system/network-info"),
      apiRequest<BackupFile[]>("/api/system/backups"),
      apiRequest<TrustedDeviceItem[]>("/api/auth/devices").catch(() => []),
      apiRequest<WifiConfig>("/api/system/wifi-config/admin").catch(() => null),
      fetchDeployedVersion(),
    ]);
    setNet(n);
    setBackups(b);
    setDevices(d);
    if (w) setWifiCfg(w);
    if (v) setVersionInfo(v);
  }, []);

  useEffect(() => {
    void loadMeta();
  }, [loadMeta]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const updated = await apiRequest<Restaurant>("/api/restaurant/settings", {
        method: "PUT",
        body: JSON.stringify({
          ...form,
          tax_rate: Number(form.tax_rate),
          delayed_order_minutes: Number(form.delayed_order_minutes),
        }),
      });
      onUpdated(updated);
      onToast("success", "Restaurant settings saved.");
    } catch (err) {
      onToast("error", err instanceof Error ? err.message : "Save failed.");
    }
  };

  const handleSaveWifi = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiRequest("/api/system/wifi-config", {
        method: "PUT",
        body: JSON.stringify(wifiCfg),
      });
      setWifiQrNonce((n) => n + 1);
      onToast("success", "Customer Wi-Fi QR updated!");
    } catch (err) {
      onToast("error", err instanceof Error ? err.message : "Failed to save Wi-Fi QR.");
    }
  };

  const handleRevokeDevice = async (dev: TrustedDeviceItem) => {
    try {
      await apiRequest(`/api/auth/devices/${dev.id}`, { method: "DELETE" });
      onToast("success", `Revoked ${dev.device_name}.`);
      await loadMeta();
    } catch (err) {
      onToast("error", err instanceof Error ? err.message : "Revoke failed.");
    }
  };

  const handleCheckUpdate = async () => {
    setCheckingUpdate(true);
    try {
      const info = await fetchDeployedVersion();
      if (!info) {
        onToast("info", "Offline: keeping current working version.");
        return;
      }
      setVersionInfo(info);
      const local = getKnownBuildId();
      if (local && local !== info.buildId) {
        onToast("success", `New version v${info.version} found! Applying safely...`);
        await applySafeUpdate(info.buildId);
      } else {
        onToast("success", `You are on the latest version (v${info.version}).`);
      }
    } finally {
      setCheckingUpdate(false);
    }
  };

  const handleBackup = async () => {
    try {
      const res = await apiRequest<{ filename: string }>("/api/system/backups/create", {
        method: "POST",
      });
      onToast("success", `Backup snapshot saved: ${res.filename}`);
      await loadMeta();
    } catch (err) {
      onToast("error", err instanceof Error ? err.message : "Backup failed.");
    }
  };

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 xl:grid-cols-3 gap-6">
        <form
          onSubmit={handleSave}
          className="xl:col-span-2 bg-white rounded-2xl border border-cream-200 p-6 shadow-card space-y-4 text-sm"
        >
          <h2 className="font-bold text-stone-900 text-base">{t("admin.restaurantBranding")}</h2>

          {/* Original Logo Upload (stored locally in uploads/logos/) */}
          <div className="flex items-center gap-4 p-4 rounded-xl bg-cream-50 border border-cream-200">
            {restaurant.logo_url ? (
              <img
                src={restaurant.logo_url}
                alt={restaurant.name}
                className="w-16 h-16 rounded-xl object-contain bg-white border border-cream-200 p-1 shrink-0"
              />
            ) : (
              <div className="w-16 h-16 rounded-xl border-2 border-dashed border-brand-700/30 bg-white flex items-center justify-center text-[10px] font-bold text-stone-400 shrink-0">
                Logo Slot
              </div>
            )}
            <div className="space-y-1">
              <div className="font-bold text-stone-800 text-sm">{t("admin.originalLogo")}</div>
              <p className="text-xs text-stone-500">
                Upload your PNG/JPG/SVG logo here — saved locally for offline use across menu, bills &amp; QR cards.
              </p>
              <label className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-brand-700 hover:bg-brand-800 text-white text-xs font-bold cursor-pointer">
                <Upload className="w-3.5 h-3.5" />
                {uploadingLogo ? t("common.loading") : t("admin.uploadLogo")}
                <input type="file" accept="image/*" onChange={handleUploadLogo} className="hidden" />
              </label>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-bold text-stone-600 mb-1">Restaurant Name (English)</label>
              <input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} className="w-full px-3 py-2 rounded-xl border border-cream-300" />
            </div>
            <div>
              <label className="block text-xs font-bold text-stone-600 mb-1">Marathi Name / Tagline</label>
              <input value={form.tagline} onChange={(e) => setForm({ ...form, tagline: e.target.value })} className="w-full px-3 py-2 rounded-xl border border-cream-300" />
            </div>
            <div>
              <label className="block text-xs font-bold text-stone-600 mb-1">Phone</label>
              <input value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} className="w-full px-3 py-2 rounded-xl border border-cream-300" />
            </div>
            <div>
              <label className="block text-xs font-bold text-stone-600 mb-1">GST / Tax ID</label>
              <input value={form.gst_number} onChange={(e) => setForm({ ...form, gst_number: e.target.value })} className="w-full px-3 py-2 rounded-xl border border-cream-300" />
            </div>
            <div>
              <label className="block text-xs font-bold text-stone-600 mb-1">Tax Label</label>
              <input value={form.tax_name} onChange={(e) => setForm({ ...form, tax_name: e.target.value })} className="w-full px-3 py-2 rounded-xl border border-cream-300" />
            </div>
            <div>
              <label className="block text-xs font-bold text-stone-600 mb-1">Tax Rate (%)</label>
              <input type="number" step="0.1" min="0" value={form.tax_rate} onChange={(e) => setForm({ ...form, tax_rate: e.target.value })} className="w-full px-3 py-2 rounded-xl border border-cream-300" />
            </div>
            <div>
              <label className="block text-xs font-bold text-stone-600 mb-1">UPI ID (Displayed for manual billing)</label>
              <input value={form.upi_id} onChange={(e) => setForm({ ...form, upi_id: e.target.value })} className="w-full px-3 py-2 rounded-xl border border-cream-300" />
            </div>
            <div>
              <label className="block text-xs font-bold text-stone-600 mb-1">Delayed Order Highlight (minutes)</label>
              <input type="number" min="3" value={form.delayed_order_minutes} onChange={(e) => setForm({ ...form, delayed_order_minutes: Number(e.target.value) })} className="w-full px-3 py-2 rounded-xl border border-cream-300" />
            </div>
          </div>
          <div>
            <label className="block text-xs font-bold text-stone-600 mb-1">Address</label>
            <textarea rows={2} value={form.address} onChange={(e) => setForm({ ...form, address: e.target.value })} className="w-full px-3 py-2 rounded-xl border border-cream-300" />
          </div>
          <div className="flex flex-wrap gap-5 pt-1">
            <label className="inline-flex items-center gap-2 text-xs font-bold text-stone-700">
              <input type="checkbox" checked={form.accept_orders} onChange={(e) => setForm({ ...form, accept_orders: e.target.checked })} />
              Accept incoming QR orders
            </label>
            <label className="inline-flex items-center gap-2 text-xs font-bold text-stone-700">
              <input type="checkbox" checked={form.allow_legacy_table_url} onChange={(e) => setForm({ ...form, allow_legacy_table_url: e.target.checked })} />
              Allow legacy URL without token (?table=1)
            </label>
          </div>
          <button type="submit" className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-brand-700 hover:bg-brand-800 text-white font-bold text-xs">
            <Save className="w-4 h-4" />
            {t("admin.saveSettings")}
          </button>
        </form>

        <div className="space-y-6">
          {/* Local Network Info */}
          <div className="bg-white rounded-2xl border border-cream-200 p-5 shadow-card space-y-3 text-xs">
            <div className="flex items-center gap-2 font-bold text-stone-900 text-sm">
              <Wifi className="w-4 h-4 text-brand-700" />
              {t("admin.localWifiUrls")}
            </div>
            {net && (
              <div className="space-y-2 text-stone-600 break-all">
                <div><strong>LAN IP:</strong> <span className="font-mono text-brand-800">{net.lan_ip}:{net.port}</span></div>
                <div><strong>Customer:</strong> <div className="font-mono bg-cream-50 p-1.5 rounded">{net.customer_url_example}</div></div>
                <div><strong>Kitchen:</strong> <div className="font-mono bg-cream-50 p-1.5 rounded">{net.kitchen_url}</div></div>
                <div><strong>Admin:</strong> <div className="font-mono bg-cream-50 p-1.5 rounded">{net.admin_url}</div></div>
                <div className="pt-3 border-t border-cream-200 text-center">
                  <div className="font-bold text-stone-800 mb-2">Scan on Kitchen Staff Phone</div>
                  <img
                    src="/api/system/kitchen-qr"
                    alt="Kitchen display QR"
                    className="w-36 h-36 mx-auto rounded-xl border border-cream-200"
                  />
                </div>
              </div>
            )}
          </div>

          {/* App Version & Auto-Update */}
          <div className="bg-white rounded-2xl border border-cream-200 p-5 shadow-card space-y-3 text-xs">
            <div className="flex items-center justify-between">
              <div className="font-bold text-stone-900 text-sm">App Version &amp; Updates</div>
              <span className="px-2.5 py-0.5 rounded-full bg-emerald-50 text-emerald-800 border border-emerald-200 font-extrabold">
                v{versionInfo?.version || "2.1.0"}
              </span>
            </div>
            <div className="text-stone-500">
              Build: <span className="font-mono text-stone-700">{versionInfo?.buildId || "2.1.0"}</span>
            </div>
            <p className="text-[11px] text-stone-500">
              Installed apps check the local server automatically and apply updates safely without logging you out or affecting orders.
            </p>
            <button
              type="button"
              disabled={checkingUpdate}
              onClick={() => void handleCheckUpdate()}
              className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl bg-brand-700 hover:bg-brand-800 text-white font-bold disabled:opacity-60"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${checkingUpdate ? "animate-spin" : ""}`} />
              {checkingUpdate ? "Checking..." : "Check for Updates"}
            </button>
          </div>
        </div>
      </div>

      {/* Loud Offline Voice Notifications + Wi-Fi QR */}
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
        <div className="bg-white rounded-2xl border border-cream-200 p-6 shadow-card space-y-4 text-sm">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 font-bold text-stone-900 text-base">
              <Volume2 className="w-5 h-5 text-accent-600" />
              Voice Order Notifications (Offline)
            </div>
            <span
              className={`px-2.5 py-0.5 rounded-full text-[11px] font-extrabold border ${
                soundState === "active"
                  ? "bg-emerald-50 text-emerald-800 border-emerald-200"
                  : soundState === "blocked"
                    ? "bg-amber-50 text-amber-800 border-amber-300"
                    : "bg-red-50 text-red-700 border-red-200"
              }`}
            >
              {soundState === "active"
                ? "Always ON"
                : soundState === "blocked"
                  ? "Tap Test to Unlock"
                  : "Muted"}
            </span>
          </div>

          <p className="text-xs text-stone-500">
            Uses prerecorded local English &amp; Marathi voice MP3s for every table — works 100% offline. Active language on this device: <strong>{lang === "mr" ? "मराठी" : "English"}</strong>.
          </p>

          <div className="space-y-3">
            <div>
              <div className="flex justify-between text-xs font-bold text-stone-700 mb-1">
                <span>Notification Volume</span>
                <span>{volume}%</span>
              </div>
              <input
                type="range"
                min={20}
                max={100}
                step={5}
                value={volume}
                onChange={(e) => {
                  const v = Number(e.target.value);
                  setVolume(v);
                  setSoundVolume(v / 100);
                }}
                className="w-full accent-accent-600"
              />
            </div>

            <div className="flex items-center justify-between gap-3">
              <label className="text-xs font-bold text-stone-700">
                Repeat unaccepted order alert every
              </label>
              <select
                value={repeatSec}
                onChange={(e) => {
                  const s = Number(e.target.value);
                  setRepeatSec(s);
                  setRepeatIntervalSeconds(s);
                }}
                className="px-3 py-1.5 rounded-lg border border-cream-300 text-xs font-bold bg-cream-50"
              >
                <option value={10}>10 sec</option>
                <option value={15}>15 sec (Recommended)</option>
                <option value={30}>30 sec</option>
                <option value={60}>60 sec</option>
              </select>
            </div>
          </div>

          <div className="flex flex-wrap gap-2 pt-1">
            <button
              type="button"
              onClick={() => {
                setSoundEnabled(true);
                playTestVoiceAnnouncement(1);
                onToast("info", "Playing Table 1 voice test!");
              }}
              className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-accent-600 hover:bg-accent-700 text-white text-xs font-extrabold"
            >
              <Play className="w-3.5 h-3.5" />
              Test Sound ({lang === "mr" ? "टेबल १" : "Table 1"})
            </button>
            <button
              type="button"
              onClick={() => playTestVoiceAnnouncement(3)}
              className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-brand-700 hover:bg-brand-800 text-white text-xs font-extrabold"
            >
              <Play className="w-3.5 h-3.5" />
              Test ({lang === "mr" ? "टेबल ३" : "Table 3"})
            </button>
          </div>
          <div className="text-[11px] text-stone-400">
            Note: Voice volume also follows your laptop/phone system volume. Keep the screen open or use the SP Admin Android app for background alerts.
          </div>
        </div>

        {/* Customer Wi-Fi Connection QR */}
        <div className="bg-white rounded-2xl border border-cream-200 p-6 shadow-card space-y-4 text-sm">
          <div className="flex items-center gap-2 font-bold text-stone-900 text-base">
            <QrCode className="w-5 h-5 text-brand-700" />
            Customer Wi-Fi QR Code (No Internet Needed)
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 items-center">
            <form onSubmit={handleSaveWifi} className="space-y-2.5 text-xs">
              <div>
                <label className="block font-bold text-stone-600 mb-1">Wi-Fi Name (SSID)</label>
                <input
                  required
                  value={wifiCfg.ssid}
                  onChange={(e) => setWifiCfg({ ...wifiCfg, ssid: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border border-cream-300"
                />
              </div>
              <div>
                <label className="block font-bold text-stone-600 mb-1">Security</label>
                <select
                  value={wifiCfg.security}
                  onChange={(e) =>
                    setWifiCfg({ ...wifiCfg, security: e.target.value as WifiConfig["security"] })
                  }
                  className="w-full px-3 py-2 rounded-xl border border-cream-300 bg-white"
                >
                  <option value="WPA">WPA / WPA2 / WPA3</option>
                  <option value="nopass">Open (No Password)</option>
                </select>
              </div>
              {wifiCfg.security !== "nopass" && (
                <div>
                  <label className="block font-bold text-stone-600 mb-1">Wi-Fi Password</label>
                  <input
                    value={wifiCfg.password}
                    onChange={(e) => setWifiCfg({ ...wifiCfg, password: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-cream-300"
                    placeholder="Enter router password"
                  />
                </div>
              )}
              <button
                type="submit"
                className="w-full py-2 rounded-xl bg-brand-700 hover:bg-brand-800 text-white font-bold"
              >
                Save &amp; Update Wi-Fi QR
              </button>
            </form>

            <div className="text-center space-y-2">
              <img
                src={`/api/system/wifi-qr?v=${wifiQrNonce}`}
                alt="Restaurant Wi-Fi QR"
                className="w-36 h-36 mx-auto rounded-xl border border-cream-200 p-1 bg-white"
              />
              <a
                href="/api/system/wifi-qr"
                download="ShreePrasad-WiFi-QR.png"
                className="inline-flex items-center gap-1 text-xs font-bold text-brand-700 hover:underline"
              >
                <Download className="w-3.5 h-3.5" />
                Download Wi-Fi QR
              </a>
            </div>
          </div>
          <div className="p-3 rounded-xl bg-cream-50 border border-cream-200 text-[11px] text-stone-600 space-y-1">
            <div><strong>EN:</strong> 1) Scan Wi-Fi QR to connect. If phone says &ldquo;No internet&rdquo;, tap <em>Keep / Stay connected</em>. 2) Scan your Table QR to order.</div>
            <div><strong>मराठी:</strong> १) Wi-Fi QR स्कॅन करून कनेक्ट करा. &ldquo;इंटरनेट नाही&rdquo; दिसल्यास <em>कनेक्टेड ठेवा</em> दाबा. २) ऑर्डरसाठी टेबल QR स्कॅन करा.</div>
          </div>
        </div>
      </div>

      {/* Trusted Devices + Local Backups */}
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
        <div className="bg-white rounded-2xl border border-cream-200 p-5 shadow-card space-y-3">
          <div className="flex items-center gap-2 font-bold text-stone-900 text-sm">
            <ShieldCheck className="w-4 h-4 text-brand-700" />
            Trusted Devices (Persistent Login)
          </div>
          <div className="space-y-2 max-h-60 overflow-y-auto text-xs">
            {devices.length === 0 ? (
              <p className="text-stone-400">No active trusted devices yet.</p>
            ) : (
              devices.map((d) => (
                <div
                  key={d.id}
                  className="flex items-center justify-between gap-2 p-2.5 rounded-xl bg-cream-50 border border-cream-200"
                >
                  <div className="min-w-0">
                    <div className="font-bold text-stone-800 flex items-center gap-1.5 flex-wrap">
                      <span>{d.device_name}</span>
                      {d.is_current && (
                        <span className="px-1.5 py-0.5 rounded bg-emerald-100 text-emerald-800 text-[10px] font-extrabold">
                          This Device
                        </span>
                      )}
                    </div>
                    <div className="text-[11px] text-stone-500 truncate">
                      {d.user_name} ({d.role}) • {d.ip_address || "LAN"} • {formatDateTime(d.last_seen_at)}
                    </div>
                  </div>
                  {!d.is_current && (
                    <button
                      type="button"
                      onClick={() => void handleRevokeDevice(d)}
                      className="px-2.5 py-1.5 rounded-lg bg-red-50 hover:bg-red-100 text-red-700 border border-red-200 font-bold text-[11px] inline-flex items-center gap-1 shrink-0"
                    >
                      <Trash2 className="w-3 h-3" />
                      Revoke
                    </button>
                  )}
                </div>
              ))
            )}
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-cream-200 p-5 shadow-card space-y-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2 font-bold text-stone-900 text-sm">
              <Database className="w-4 h-4 text-accent-600" />
              {t("admin.localBackups")}
            </div>
            <button
              type="button"
              onClick={() => void handleBackup()}
              className="px-3 py-1.5 rounded-lg bg-accent-600 text-white text-xs font-bold hover:bg-accent-700"
            >
              {t("admin.backupNow")}
            </button>
          </div>
          <div className="space-y-2 max-h-52 overflow-y-auto">
            {backups.length === 0 ? (
              <p className="text-xs text-stone-400">No snapshots yet.</p>
            ) : (
              backups.map((b) => (
                <div key={b.filename} className="flex items-center justify-between gap-2 text-xs p-2 rounded-lg bg-cream-50 border border-cream-200">
                  <div className="truncate font-mono text-stone-700">{b.filename}</div>
                  <button
                    type="button"
                    onClick={() => void downloadWithAuth(`/api/system/backups/download/${b.filename}`, b.filename)}
                    className="p-1 text-brand-700 hover:bg-cream-200 rounded"
                    title="Download backup"
                  >
                    <Download className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
