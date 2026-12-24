import React, { useCallback, useEffect, useState } from "react";
import { QrCode, Download, Printer, RefreshCw, ExternalLink, Receipt } from "lucide-react";
import type { Invoice, RestaurantTable } from "../types";
import { apiRequest, formatMoney } from "../services/api";
import { Modal } from "../components/Modal";
import { useI18n } from "../i18n";

interface TableManagementProps {
  currencySymbol: string;
  onToast: (type: "success" | "error" | "info", msg: string) => void;
}

interface WifiMeta {
  ssid: string;
  security: string;
  has_password: boolean;
  configured: boolean;
}

export const TableManagement: React.FC<TableManagementProps> = ({
  currencySymbol,
  onToast,
}) => {
  const { t } = useI18n();
  const [tables, setTables] = useState<RestaurantTable[]>([]);
  const [invoices, setInvoices] = useState<Invoice[]>([]);
  const [wifiMeta, setWifiMeta] = useState<WifiMeta | null>(null);
  const [qrModal, setQrModal] = useState<RestaurantTable | null>(null);
  const [regenerating, setRegenerating] = useState(false);

  const load = useCallback(async () => {
    const [tbls, invs, wifi] = await Promise.all([
      apiRequest<RestaurantTable[]>("/api/tables"),
      apiRequest<Invoice[]>("/api/billing/invoices"),
      apiRequest<WifiMeta>("/api/system/wifi-config").catch(() => null),
    ]);
    setTables(tbls);
    setInvoices(invs);
    setWifiMeta(wifi);
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const handleRegenerateAll = async () => {
    setRegenerating(true);
    try {
      const res = await apiRequest<{ count: number }>("/api/tables/regenerate-all-qr", {
        method: "POST",
      });
      onToast("success", `Regenerated ${res.count} table QR codes.`);
      await load();
    } finally {
      setRegenerating(false);
    }
  };

  const handleGenerateBill = async (table: RestaurantTable) => {
    if (!table.active_session_id) return;
    try {
      await apiRequest("/api/billing/invoices/generate", {
        method: "POST",
        body: JSON.stringify({ table_session_id: table.active_session_id }),
      });
      onToast("success", `Bill generated for ${table.display_name}. Open Billing & Sales to record payment.`);
      await load();
    } catch (err) {
      onToast("error", err instanceof Error ? err.message : "Could not generate bill.");
    }
  };

  const buildTwoStepCardHtml = (table: RestaurantTable, nonce: number) => {
    const src = `${table.qr_image_path || `/api/tables/${table.id}/qr-download`}?t=${nonce}`;
    const wifiSrc = `/api/system/wifi-qr?t=${nonce}`;
    const ssid = (wifiMeta?.ssid || "Restaurant Hotspot").replace(/</g, "&lt;");
    return `
  <div class="card">
    <div class="hdr" style="display:flex;align-items:center;justify-content:center;gap:14px;">
      <img src="/uploads/logos/shree-prasad-logo.png?v=2.4.1" alt="Logo" style="width:62px;height:62px;border-radius:14px;background:#000;padding:2px;object-fit:contain;border:2px solid #D97706;" />
      <div style="text-align:left;">
        <h1>Shree Prasad Khanaval</h1>
        <p>श्री प्रसाद खानावळ</p>
      </div>
    </div>
    <div class="tbl-wrap"><span class="tbl">TABLE ${table.table_number} • टेबल ${table.table_number}</span></div>
    <div class="steps">
      <div class="step">
        <div class="badge">STEP 1 • पायरी १</div>
        <h3>Connect Free Wi-Fi<br/>मोफत Wi-Fi कनेक्ट करा</h3>
        <img src="${wifiSrc}" alt="Wi-Fi QR" />
        <div class="ssid">${ssid}</div>
        <p class="hint">If phone says &ldquo;No internet&rdquo;, tap <b>Keep / Stay connected</b>.<br/>&ldquo;इंटरनेट नाही&rdquo; दिसल्यास <b>कनेक्टेड ठेवा</b> दाबा.</p>
      </div>
      <div class="step">
        <div class="badge step2">STEP 2 • पायरी २</div>
        <h3>Scan Menu &amp; Order<br/>मेनू उघडून ऑर्डर द्या</h3>
        <img src="${src}" alt="Table ${table.table_number} QR" class="tbl-qr" />
        <div class="ssid">No Mobile Data Needed</div>
        <p class="hint">No app • No login • Instant order<br/>अ‍ॅप नाही • लॉगिन नाही • थेट ऑर्डर</p>
      </div>
    </div>
    <p class="foot">Powered by ScanServe • Offline Local Hotspot Ordering</p>
  </div>`;
  };

  const openPrintWindow = (list: RestaurantTable[], title: string) => {
    const win = window.open("", "_blank", "width=920,height=780");
    if (!win) return;
    const nonce = Date.now();
    win.document.write(`<!doctype html>
<html>
<head>
  <meta charset="UTF-8" />
  <title>${title}</title>
  <style>
    body { margin: 0; padding: 20px; background: #fff; font-family: "Segoe UI", "Nirmala UI", sans-serif; display: flex; flex-direction: column; align-items: center; gap: 24px; }
    .card { width: 720px; max-width: 100%; border: 4px solid #14532D; border-radius: 24px; overflow: hidden; text-align: center; background: #fff; page-break-after: always; }
    .card:last-child { page-break-after: auto; }
    .hdr { background: #14532D; color: #fff; padding: 18px 16px 14px; border-bottom: 5px solid #D97706; }
    .hdr h1 { margin: 0; font-size: 26px; font-weight: 800; }
    .hdr p { margin: 4px 0 0; font-size: 20px; font-weight: 700; color: #FDE68A; }
    .tbl-wrap { margin: 14px 0 8px; }
    .tbl { display: inline-block; background: #D97706; color: #fff; font-size: 24px; font-weight: 900; padding: 8px 34px; border-radius: 999px; }
    .steps { display: grid; grid-template-columns: 1fr 1fr; gap: 18px; padding: 10px 22px 18px; }
    .step { border: 2px solid #E7E5E4; border-radius: 18px; padding: 14px; background: #FBF6EE; }
    .badge { display: inline-block; background: #14532D; color: #fff; font-size: 11px; font-weight: 800; padding: 3px 12px; border-radius: 999px; margin-bottom: 6px; }
    .badge.step2 { background: #D97706; }
    .step h3 { margin: 0 0 10px; font-size: 14px; font-weight: 800; color: #1C1917; line-height: 1.35; }
    .step img { width: 220px; height: 220px; object-fit: contain; background: #fff; border: 1px solid #D6D3D1; border-radius: 12px; padding: 6px; }
    .step img.tbl-qr { object-fit: cover; object-position: center 52%; padding: 0; }
    .ssid { font-weight: 800; font-size: 13px; color: #14532D; margin-top: 8px; }
    .hint { font-size: 11px; color: #57534E; margin: 6px 0 0; line-height: 1.45; }
    .foot { font-size: 11px; color: #78716C; margin: 0 0 14px; }
    @media print { body { padding: 0; } }
  </style>
</head>
<body>
  ${list.map((tbl) => buildTwoStepCardHtml(tbl, nonce)).join("\n")}
  <script>window.addEventListener("load", () => setTimeout(() => window.print(), 300));</script>
</body>
</html>`);
    win.document.close();
  };

  const handlePrintQr = (table: RestaurantTable) => {
    openPrintWindow([table], `Shree Prasad Khanaval - Table ${table.table_number} Standee`);
  };

  const getPaymentStatusForTable = (table: RestaurantTable): { label: string; className: string } => {
    const matching = invoices.find(
      (i) => table.active_session_id && i.table_session_id === table.active_session_id
    );
    if (!matching) {
      if (table.active_order_count > 0) {
        return { label: t("common.unpaid"), className: "bg-amber-50 text-amber-800 border-amber-200" };
      }
      return { label: t("common.noBill"), className: "bg-stone-100 text-stone-500 border-stone-200" };
    }
    if (matching.payment_status === "paid") {
      return { label: t("common.paid"), className: "bg-emerald-100 text-emerald-800 border-emerald-200" };
    }
    if (matching.payment_status === "partially_paid") {
      return { label: t("common.partial"), className: "bg-amber-100 text-amber-800 border-amber-200" };
    }
    return { label: t("common.unpaid"), className: "bg-red-50 text-red-700 border-red-200" };
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-extrabold text-stone-900 text-lg">
            Restaurant Tables ({tables.length})
          </h2>
          <p className="text-xs text-stone-500">
            Simple overview of all 4 tables — status, active orders, bill total, payment status &amp; printable QR codes.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => openPrintWindow(tables, "Shree Prasad Khanaval - All 4 Table Standees")}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-accent-600 hover:bg-accent-700 text-white text-xs font-bold"
          >
            <Printer className="w-3.5 h-3.5" />
            Print All 4 Cards (Wi-Fi + Table QR)
          </button>
          <button
            type="button"
            disabled={regenerating}
            onClick={() => void handleRegenerateAll()}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-white border border-cream-300 text-xs font-bold text-stone-700 hover:bg-cream-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${regenerating ? "animate-spin" : ""}`} />
            {t("admin.regenerateAllQr")}
          </button>
        </div>
      </div>

      {wifiMeta && !wifiMeta.configured && (
        <div className="px-4 py-3 rounded-2xl bg-amber-50 border border-amber-300 text-amber-950 text-xs font-semibold">
          <strong>Tip for one-scan Wi-Fi join:</strong> Open <strong>Settings → Customer Wi-Fi QR Code</strong> and save your hotspot name (<code>{wifiMeta.ssid}</code>) &amp; password once before printing these table standees.
        </div>
      )}

      {/* 4 Clean Table Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
        {tables.map((tbl) => {
          const pay = getPaymentStatusForTable(tbl);
          const occupied = tbl.status === "occupied" || tbl.active_order_count > 0;
          return (
            <div
              key={tbl.id}
              className={`bg-white rounded-2xl border-2 p-5 shadow-card flex flex-col justify-between ${
                occupied ? "border-accent-500" : "border-cream-200"
              }`}
            >
              <div>
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <h3 className="font-extrabold text-stone-900 text-2xl">
                      {t("common.table")} {tbl.table_number}
                    </h3>
                    <span className="text-xs text-stone-500">Seats {tbl.capacity}</span>
                  </div>
                  <span
                    className={`px-3 py-1 rounded-full text-xs font-extrabold border ${
                      occupied
                        ? "bg-accent-100 text-accent-700 border-accent-200"
                        : "bg-emerald-50 text-emerald-800 border-emerald-200"
                    }`}
                  >
                    {occupied ? t("common.occupied") : t("common.free")}
                  </span>
                </div>

                <div className="mt-4 space-y-2 text-sm bg-cream-50 rounded-xl border border-cream-200 p-3.5">
                  <div className="flex justify-between">
                    <span className="text-stone-500">{t("admin.orders")}</span>
                    <span className="font-extrabold text-stone-900">{tbl.active_order_count}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-stone-500">{t("common.totalAmount")}</span>
                    <span className="font-extrabold text-brand-800">
                      {formatMoney(tbl.active_session_total, currencySymbol)}
                    </span>
                  </div>
                  <div className="flex items-center justify-between pt-1 border-t border-cream-200">
                    <span className="text-stone-500">{t("common.status")}</span>
                    <span className={`px-2.5 py-0.5 rounded-full text-xs font-bold border ${pay.className}`}>
                      {pay.label}
                    </span>
                  </div>
                </div>
              </div>

              <div className="mt-4 flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => setQrModal(tbl)}
                  className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2.5 rounded-xl bg-brand-700 hover:bg-brand-800 text-white text-xs font-bold"
                >
                  <QrCode className="w-4 h-4" />
                  {t("admin.qrCode")}
                </button>
                <a
                  href={`/menu?table=${tbl.table_number}&token=${tbl.qr_token}`}
                  target="_blank"
                  rel="noreferrer"
                  className="p-2.5 rounded-xl bg-cream-100 hover:bg-cream-200 text-stone-700"
                  title="Open customer menu"
                >
                  <ExternalLink className="w-4 h-4" />
                </a>
                {tbl.active_order_count > 0 && tbl.active_session_id && (
                  <button
                    type="button"
                    onClick={() => void handleGenerateBill(tbl)}
                    className="p-2.5 rounded-xl bg-accent-50 hover:bg-accent-100 text-accent-700 border border-accent-200"
                    title={t("admin.generateBill")}
                  >
                    <Receipt className="w-4 h-4" />
                  </button>
                )}
              </div>
            </div>
          );
        })}
      </div>

      {/* Printable QR Modal */}
      <Modal
        open={qrModal !== null}
        onClose={() => setQrModal(null)}
        title={qrModal ? `Shree Prasad Khanaval — ${qrModal.display_name} QR` : ""}
        maxWidth="max-w-md"
      >
        {qrModal && (
          <div className="text-center space-y-4">
            <img
              src={`${qrModal.qr_image_path || `/api/tables/${qrModal.id}/qr-download`}?t=${Date.now()}`}
              alt={`QR code for ${qrModal.display_name}`}
              className="mx-auto w-64 rounded-2xl border border-cream-200 shadow-sm"
            />
            <div className="text-xs text-stone-500 break-all bg-cream-50 p-2.5 rounded-xl border border-cream-200">
              {qrModal.qr_url}
            </div>
            <div className="flex gap-2">
              <a
                href={`/api/tables/${qrModal.id}/qr-download`}
                className="flex-1 inline-flex items-center justify-center gap-1.5 py-2.5 rounded-xl bg-brand-700 text-white text-xs font-bold hover:bg-brand-800"
              >
                <Download className="w-4 h-4" />
                Download PNG
              </a>
              <button
                type="button"
                onClick={() => handlePrintQr(qrModal)}
                className="flex-1 inline-flex items-center justify-center gap-1.5 py-2.5 rounded-xl bg-accent-600 text-white text-xs font-bold hover:bg-accent-700"
              >
                <Printer className="w-4 h-4" />
                Print Card
              </button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
};
