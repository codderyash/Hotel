import React, { useCallback, useEffect, useState } from "react";
import { Download, Printer, Banknote, ShieldCheck } from "lucide-react";
import type { Invoice, Restaurant } from "../types";
import { apiRequest, downloadWithAuth, formatDateTime, formatMoney } from "../services/api";
import { Modal } from "../components/Modal";
import { useI18n } from "../i18n";

interface BillingManagementProps {
  restaurant: Restaurant;
  onToast: (type: "success" | "error" | "info", msg: string) => void;
}

export const BillingManagement: React.FC<BillingManagementProps> = ({
  restaurant,
  onToast,
}) => {
  const { t, itemName } = useI18n();
  const [invoices, setInvoices] = useState<Invoice[]>([]);
  const [payModal, setPayModal] = useState<Invoice | null>(null);
  const [printModal, setPrintModal] = useState<Invoice | null>(null);

  const [method, setMethod] = useState<"cash" | "upi_manual" | "card_manual">("cash");
  const [amount, setAmount] = useState("");
  const [refNo, setRefNo] = useState("");
  const [note, setNote] = useState("");

  const sym = restaurant.currency_symbol || "₹";

  const load = useCallback(async () => {
    const data = await apiRequest<Invoice[]>("/api/billing/invoices");
    setInvoices(data);
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const openPayment = (inv: Invoice) => {
    setPayModal(inv);
    setMethod("cash");
    setAmount(String(inv.balance_due));
    setRefNo("");
    setNote("");
  };

  const handleRecordPayment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!payModal) return;
    try {
      await apiRequest(`/api/billing/invoices/${payModal.id}/payments`, {
        method: "POST",
        body: JSON.stringify({
          payment_method: method,
          amount: Number(amount),
          reference_number: refNo.trim() || undefined,
          verification_note: note.trim() || undefined,
        }),
      });
      setPayModal(null);
      onToast("success", "Payment recorded manually & invoice updated.");
      await load();
    } catch (err) {
      onToast("error", err instanceof Error ? err.message : "Payment failed.");
    }
  };

  const handleExportCsv = async () => {
    try {
      await downloadWithAuth("/api/billing/export-csv", "scanserve_sales_report.csv");
      onToast("success", "Sales CSV exported offline.");
    } catch (err) {
      onToast("error", err instanceof Error ? err.message : "Export failed.");
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-bold text-stone-900">{t("admin.billing")}</h2>
          <p className="text-xs text-stone-500">
            {t("admin.paymentWarning")}
          </p>
        </div>
        <button
          type="button"
          onClick={() => void handleExportCsv()}
          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-brand-700 hover:bg-brand-800 text-white text-xs font-bold"
        >
          <Download className="w-4 h-4" />
          {t("admin.exportSalesCsv")}
        </button>
      </div>

      <div className="bg-amber-50 border border-amber-200 rounded-xl px-4 py-2.5 text-xs text-amber-900 flex items-center gap-2">
        <ShieldCheck className="w-4 h-4 shrink-0" />
        {t("admin.paymentWarning")}
      </div>

      <div className="bg-white rounded-2xl border border-cream-200 shadow-card overflow-x-auto">
        <table className="w-full text-sm text-left">
          <thead className="bg-cream-50 text-xs font-bold text-stone-500 uppercase tracking-wide border-b border-cream-200">
            <tr>
              <th className="px-4 py-3">{t("admin.invoice")}</th>
              <th className="px-4 py-3">{t("common.table")}</th>
              <th className="px-4 py-3">{t("common.totalAmount")}</th>
              <th className="px-4 py-3">{t("admin.paidDue")}</th>
              <th className="px-4 py-3">{t("common.status")}</th>
              <th className="px-4 py-3 text-right">{t("common.actions")}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-cream-200">
            {invoices.length === 0 ? (
              <tr>
                <td colSpan={6} className="px-4 py-10 text-center text-stone-400">
                  {t("admin.noInvoices")}
                </td>
              </tr>
            ) : (
              invoices.map((inv) => (
                <tr key={inv.id} className="hover:bg-cream-50/70">
                  <td className="px-4 py-3">
                    <div className="font-bold text-stone-900">{inv.invoice_number}</div>
                    <div className="text-[11px] text-stone-400">{formatDateTime(inv.issued_at)}</div>
                  </td>
                  <td className="px-4 py-3 font-medium">
                    {inv.table_number ? `Table ${inv.table_number}` : "Walk-in"}
                  </td>
                  <td className="px-4 py-3 font-extrabold text-brand-800">
                    {formatMoney(inv.total_amount, sym)}
                  </td>
                  <td className="px-4 py-3 text-xs">
                    <div className="text-emerald-700 font-semibold">Paid: {formatMoney(inv.amount_paid, sym)}</div>
                    <div className="text-stone-500">Due: {formatMoney(inv.balance_due, sym)}</div>
                  </td>
                  <td className="px-4 py-3">
                    <span
                      className={`px-2.5 py-0.5 rounded-full text-xs font-bold capitalize border ${
                        inv.payment_status === "paid"
                          ? "bg-emerald-100 text-emerald-800 border-emerald-200"
                          : inv.payment_status === "partially_paid"
                            ? "bg-amber-100 text-amber-800 border-amber-200"
                            : "bg-red-50 text-red-700 border-red-200"
                      }`}
                    >
                      {inv.payment_status.replace("_", " ")}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-right whitespace-nowrap space-x-1.5">
                    {inv.payment_status !== "paid" && (
                      <button
                        type="button"
                        onClick={() => openPayment(inv)}
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-accent-600 text-white text-xs font-bold hover:bg-accent-700"
                      >
                        <Banknote className="w-3.5 h-3.5" />
                        Record Pay
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => setPrintModal(inv)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-cream-100 text-stone-700 text-xs font-bold hover:bg-cream-200"
                    >
                      <Printer className="w-3.5 h-3.5" />
                      Print
                    </button>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {/* Record Payment Modal */}
      <Modal
        open={payModal !== null}
        onClose={() => setPayModal(null)}
        title={`Record Payment — ${payModal?.invoice_number || ""}`}
      >
        <form onSubmit={handleRecordPayment} className="space-y-4 text-sm">
          <div>
            <label className="block text-xs font-bold text-stone-600 mb-1">Payment Method</label>
            <select
              value={method}
              onChange={(e) => setMethod(e.target.value as "cash" | "upi_manual" | "card_manual")}
              className="w-full px-3 py-2 rounded-xl border border-cream-300 bg-white"
            >
              <option value="cash">Cash</option>
              <option value="upi_manual">UPI (Externally Verified by Staff)</option>
              <option value="card_manual">Card Terminal (Externally Verified by Staff)</option>
            </select>
          </div>
          <div>
            <label className="block text-xs font-bold text-stone-600 mb-1">Amount Received ({sym})</label>
            <input
              type="number"
              step="0.01"
              min="0.01"
              required
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              className="w-full px-3 py-2 rounded-xl border border-cream-300"
            />
          </div>
          {method !== "cash" && (
            <div>
              <label className="block text-xs font-bold text-stone-600 mb-1">Reference / UTR / Last 4 Digits</label>
              <input
                value={refNo}
                onChange={(e) => setRefNo(e.target.value)}
                placeholder="Enter receipt or UTR reference"
                className="w-full px-3 py-2 rounded-xl border border-cream-300"
              />
            </div>
          )}
          <div>
            <label className="block text-xs font-bold text-stone-600 mb-1">Verification Note (optional)</label>
            <input
              value={note}
              onChange={(e) => setNote(e.target.value)}
              className="w-full px-3 py-2 rounded-xl border border-cream-300"
            />
          </div>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setPayModal(null)} className="px-4 py-2 rounded-xl border border-cream-300 font-semibold">
              Cancel
            </button>
            <button type="submit" className="px-5 py-2 rounded-xl bg-brand-700 text-white font-bold">
              Confirm &amp; Record
            </button>
          </div>
        </form>
      </Modal>

      {/* Printable Invoice Modal */}
      <Modal
        open={printModal !== null}
        onClose={() => setPrintModal(null)}
        title="Printable Tax Invoice"
        maxWidth="max-w-md"
      >
        {printModal && (
          <div className="space-y-4">
            <div className="border border-stone-300 rounded-xl p-4 font-mono text-xs space-y-2 bg-white">
              <div className="text-center border-b border-dashed border-stone-300 pb-2 space-y-1">
                {restaurant.logo_url && (
                  <img
                    src={restaurant.logo_url}
                    alt={restaurant.name}
                    className="w-12 h-12 object-contain mx-auto mb-1"
                  />
                )}
                <div className="font-bold text-base">{restaurant.name}</div>
                {restaurant.tagline && (
                  <div className="text-stone-700 font-semibold">{restaurant.tagline}</div>
                )}
                {restaurant.address && restaurant.address !== restaurant.name && (
                  <div className="text-stone-500">{restaurant.address}</div>
                )}
                {restaurant.gst_number && <div>GSTIN: {restaurant.gst_number}</div>}
              </div>
              <div className="flex justify-between">
                <span>Inv: {printModal.invoice_number}</span>
                <span>{printModal.table_number ? `Table ${printModal.table_number}` : "Walk-in"}</span>
              </div>
              <div className="text-stone-500">{formatDateTime(printModal.issued_at)}</div>
              <div className="border-t border-b border-dashed border-stone-300 py-2 space-y-1">
                {printModal.line_items.map((item) => (
                  <div key={item.id} className="flex justify-between">
                    <span>{item.quantity}x {itemName(item.item_name_snapshot)}</span>
                    <span>{formatMoney(item.line_total, sym)}</span>
                  </div>
                ))}
              </div>
              <div className="space-y-1">
                <div className="flex justify-between"><span>Subtotal</span><span>{formatMoney(printModal.subtotal, sym)}</span></div>
                {Number(printModal.item_discount_amount) > 0 && (
                  <div className="flex justify-between"><span>Item Discount</span><span>-{formatMoney(printModal.item_discount_amount, sym)}</span></div>
                )}
                {Number(printModal.bill_discount_amount) > 0 && (
                  <div className="flex justify-between"><span>Bill Discount</span><span>-{formatMoney(printModal.bill_discount_amount, sym)}</span></div>
                )}
                <div className="flex justify-between">
                  <span>{printModal.tax_name} ({Number(printModal.tax_rate).toFixed(1)}%)</span>
                  <span>{formatMoney(printModal.tax_amount, sym)}</span>
                </div>
                <div className="flex justify-between font-bold text-sm border-t border-stone-300 pt-1">
                  <span>{t("common.totalAmount")}</span>
                  <span>{formatMoney(printModal.total_amount, sym)}</span>
                </div>
                <div className="flex justify-between text-stone-600">
                  <span>{t("common.status")}</span>
                  <span className="uppercase font-bold">
                    {printModal.payment_status === "paid" ? t("common.paymentCompleted") : t("common.unpaid")}
                  </span>
                </div>
              </div>
              <div className="text-center text-[10px] text-stone-500 pt-2 border-t border-dashed border-stone-300">
                {restaurant.invoice_footer}
              </div>
            </div>
            <button
              type="button"
              onClick={() => window.print()}
              className="w-full py-2.5 rounded-xl bg-brand-700 text-white text-xs font-bold flex items-center justify-center gap-1.5 no-print"
            >
              <Printer className="w-4 h-4" />
              Print Invoice
            </button>
          </div>
        )}
      </Modal>
    </div>
  );
};
