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

export const TableManagement: React.FC<TableManagementProps> = ({
  currencySymbol,
  onToast,
}) => {
  const { t } = useI18n();
  const [tables, setTables] = useState<RestaurantTable[]>([]);
  const [invoices, setInvoices] = useState<Invoice[]>([]);
  const [qrModal, setQrModal] = useState<RestaurantTable | null>(null);
  const [regenerating, setRegenerating] = useState(false);

  const load = useCallback(async () => {
    const [tbls, invs] = await Promise.all([
      apiRequest<RestaurantTable[]>("/api/tables"),
      apiRequest<Invoice[]>("/api/billing/invoices"),
    ]);
    setTables(tbls);
    setInvoices(invs);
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

  const handlePrintQr = (table: RestaurantTable) => {
    const win = window.open("", "_blank", "width=620,height=860");
    if (!win) return;
    const src = `${table.qr_image_path || `/api/tables/${table.id}/qr-download`}?t=${Date.now()}`;
    win.document.write(`<!doctype html>
<html>
<head>
  <meta charset="UTF-8" />
  <title>Shree Prasad Khanaval - Table ${table.table_number} QR</title>
  <style>
    body { margin: 0; padding: 28px; display: flex; justify-content: center; background: #fff; font-family: "Segoe UI", "Nirmala UI", sans-serif; }
    .card { width: 420px; border: 5px solid #14532D; border-radius: 26px; overflow: hidden; text-align: center; background: #fff; }
    .hdr { background: #14532D; color: #fff; padding: 22px 18px 18px; border-bottom: 6px solid #D97706; }
    .hdr h1 { margin: 0; font-size: 26px; font-weight: 800; }
    .hdr p { margin: 6px 0 0; font-size: 20px; font-weight: 700; color: #FDE68A; }
    .qr { padding: 20px; }
    .qr img { width: 320px; height: 320px; object-fit: cover; object-position: center 52%; border-radius: 12px; }
    .tbl { display: inline-block; background: #D97706; color: #fff; font-size: 30px; font-weight: 900; padding: 10px 44px; border-radius: 999px; margin: 4px 0 14px; }
    .cta { font-size: 14px; font-weight: 700; color: #1C1917; margin: 0 0 6px; }
    .foot { font-size: 11px; color: #78716C; margin: 0 0 20px; }
  </style>
</head>
<body>
  <div class="card">
    <div class="hdr">
      <h1>Shree Prasad Khanaval</h1>
      <p>श्री प्रसाद खानावळ</p>
    </div>
    <div class="qr"><img src="${src}" alt="Table ${table.table_number} QR" onload="window.print()" /></div>
    <div class="tbl">TABLE ${table.table_number}</div>
    <p class="cta">Scan with your phone camera to view menu &amp; order</p>
    <p class="foot">Powered by ScanServe • Local Wi-Fi (No App Needed)</p>
  </div>
</body>
</html>`);
    win.document.close();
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
