import React, { useCallback, useEffect, useState } from "react";
import { Wifi, Database, Save, Download, Upload } from "lucide-react";
import type { Restaurant } from "../types";
import { apiRequest, downloadWithAuth } from "../services/api";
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

export const SettingsPage: React.FC<SettingsPageProps> = ({
  restaurant,
  onUpdated,
  onToast,
}) => {
  const { t } = useI18n();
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
    const [n, b] = await Promise.all([
      apiRequest<NetworkInfo>("/api/system/network-info"),
      apiRequest<BackupFile[]>("/api/system/backups"),
    ]);
    setNet(n);
    setBackups(b);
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
              Upload your PNG/JPG/SVG logo here — it is saved locally for offline use across menu, bills &amp; QR cards.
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
              <div><strong>API Docs:</strong> <div className="font-mono bg-cream-50 p-1.5 rounded">{net.api_docs_url}</div></div>
              <div className="pt-3 border-t border-cream-200 text-center">
                <div className="font-bold text-stone-800 mb-2">Scan on Kitchen Staff Phone</div>
                <img
                  src="/api/system/kitchen-qr"
                  alt="Kitchen display QR"
                  className="w-40 h-40 mx-auto rounded-xl border border-cream-200"
                />
                <div className="text-[11px] text-stone-400 mt-1">
                  Opens /kitchen directly on the restaurant Wi-Fi
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Local Backups */}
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
