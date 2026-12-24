import React, { useCallback, useEffect, useState } from "react";
import { Plus, Search, Receipt, XCircle } from "lucide-react";
import type { MenuItem, Order, OrderStatus } from "../types";
import { apiRequest, formatDateTime, formatMoney } from "../services/api";
import { StatusBadge } from "../components/StatusBadge";
import { Modal } from "../components/Modal";
import { useI18n } from "../i18n";

interface OrderManagementProps {
  currencySymbol: string;
  refreshSignal: number;
  onToast: (type: "success" | "error" | "info", msg: string) => void;
  onGoToBilling: () => void;
}

export const OrderManagement: React.FC<OrderManagementProps> = ({
  currencySymbol,
  refreshSignal,
  onToast,
  onGoToBilling,
}) => {
  const { t, itemName } = useI18n();
  const [orders, setOrders] = useState<Order[]>([]);
  const [menuItems, setMenuItems] = useState<MenuItem[]>([]);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [dateFilter, setDateFilter] = useState("");

  const [manualOpen, setManualOpen] = useState(false);
  const [manualTable, setManualTable] = useState("");
  const [manualCustomer, setManualCustomer] = useState("");
  const [manualCart, setManualCart] = useState<{ id: number; qty: number }[]>([]);

  const [cancelTarget, setCancelTarget] = useState<Order | null>(null);
  const [cancelReason, setCancelReason] = useState("Customer requested cancellation");

  const load = useCallback(async () => {
    const q = new URLSearchParams();
    if (search.trim()) q.set("search", search.trim());
    if (statusFilter !== "all") q.set("status", statusFilter);
    if (dateFilter) q.set("date", dateFilter);
    const data = await apiRequest<Order[]>(`/api/orders?${q.toString()}`);
    setOrders(data);
  }, [search, statusFilter, dateFilter]);

  useEffect(() => {
    void load();
  }, [load, refreshSignal]);

  useEffect(() => {
    void apiRequest<MenuItem[]>("/api/menu/items?available_only=true").then(setMenuItems);
  }, []);

  const handleStatusChange = async (orderId: number, status: OrderStatus, reason?: string) => {
    try {
      await apiRequest(`/api/orders/${orderId}/status`, {
        method: "PATCH",
        body: JSON.stringify({ status, cancel_reason: reason }),
      });
      onToast("success", `Order updated to ${status}.`);
      await load();
    } catch (err) {
      onToast("error", err instanceof Error ? err.message : "Update failed.");
    }
  };

  const handleGenerateBill = async (order: Order) => {
    try {
      await apiRequest("/api/billing/invoices/generate", {
        method: "POST",
        body: JSON.stringify(
          order.table_session_id
            ? { table_session_id: order.table_session_id }
            : { order_id: order.id }
        ),
      });
      onToast("success", "Invoice generated! Opening Billing Desk.");
      onGoToBilling();
    } catch (err) {
      onToast("error", err instanceof Error ? err.message : "Could not generate invoice.");
    }
  };

  const handleCreateManualOrder = async (e: React.FormEvent) => {
    e.preventDefault();
    if (manualCart.length === 0) {
      onToast("error", "Add at least one item to the walk-in order.");
      return;
    }
    try {
      await apiRequest("/api/orders/manual", {
        method: "POST",
        body: JSON.stringify({
          table_number: manualTable ? Number(manualTable) : undefined,
          customer_name: manualCustomer.trim() || undefined,
          items: manualCart.map((c) => ({ menu_item_id: c.id, quantity: c.qty })),
        }),
      });
      setManualOpen(false);
      setManualTable("");
      setManualCustomer("");
      setManualCart([]);
      onToast("success", "Manual order created and sent to kitchen.");
      await load();
    } catch (err) {
      onToast("error", err instanceof Error ? err.message : "Failed to create order.");
    }
  };

  const toggleManualItem = (id: number, delta: number) => {
    setManualCart((prev) => {
      const idx = prev.findIndex((p) => p.id === id);
      if (idx === -1 && delta > 0) return [...prev, { id, qty: delta }];
      if (idx === -1) return prev;
      const next = prev[idx].qty + delta;
      if (next <= 0) return prev.filter((p) => p.id !== id);
      return prev.map((p, i) => (i === idx ? { ...p, qty: next } : p));
    });
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative">
            <Search className="w-4 h-4 text-stone-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Order ID or name..."
              className="pl-9 pr-3 py-2 rounded-xl border border-cream-300 bg-white text-sm w-48"
            />
          </div>
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="px-3 py-2 rounded-xl border border-cream-300 bg-white text-sm"
          >
            <option value="all">{t("admin.allStatuses")}</option>
            <option value="placed">{t("status.placed")}</option>
            <option value="accepted">{t("status.accepted")}</option>
            <option value="preparing">{t("status.preparing")}</option>
            <option value="ready">{t("status.ready")}</option>
            <option value="served">{t("status.served")}</option>
            <option value="completed">{t("status.completed")}</option>
            <option value="cancelled">{t("status.cancelled")}</option>
          </select>
          <input
            type="date"
            value={dateFilter}
            onChange={(e) => setDateFilter(e.target.value)}
            className="px-3 py-2 rounded-xl border border-cream-300 bg-white text-sm"
          />
        </div>

        <button
          type="button"
          onClick={() => setManualOpen(true)}
          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-accent-600 hover:bg-accent-700 text-white text-xs font-bold"
        >
          <Plus className="w-4 h-4" />
          {t("admin.manualOrder")}
        </button>
      </div>

      <div className="bg-white rounded-2xl border border-cream-200 shadow-card overflow-x-auto">
        <table className="w-full text-sm text-left">
          <thead className="bg-cream-50 text-xs font-bold text-stone-500 uppercase tracking-wide border-b border-cream-200">
            <tr>
              <th className="px-4 py-3">Order</th>
              <th className="px-4 py-3">Table</th>
              <th className="px-4 py-3">Items</th>
              <th className="px-4 py-3">Total</th>
              <th className="px-4 py-3">Status</th>
              <th className="px-4 py-3 text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-cream-200">
            {orders.length === 0 ? (
              <tr>
                <td colSpan={6} className="px-4 py-10 text-center text-stone-400">
                  No orders found matching filters.
                </td>
              </tr>
            ) : (
              orders.map((o) => (
                <tr key={o.id} className="hover:bg-cream-50/70">
                  <td className="px-4 py-3">
                    <div className="font-bold text-stone-900">{o.order_code}</div>
                    <div className="text-[11px] text-stone-400">
                      {formatDateTime(o.placed_at)} • {o.source.toUpperCase()}
                    </div>
                  </td>
                  <td className="px-4 py-3 font-semibold text-stone-700">
                    {o.table_display_name || "Walk-in"}
                  </td>
                  <td className="px-4 py-3 text-xs text-stone-600 max-w-xs">
                    {o.items.map((i) => `${i.quantity}× ${itemName(i.item_name_snapshot)}`).join(", ")}
                  </td>
                  <td className="px-4 py-3 font-bold text-brand-800 whitespace-nowrap">
                    {formatMoney(o.total_amount, currencySymbol)}
                  </td>
                  <td className="px-4 py-3">
                    <StatusBadge status={o.status} />
                  </td>
                  <td className="px-4 py-3 text-right whitespace-nowrap space-x-1.5">
                    {o.status !== "cancelled" && (
                      <button
                        type="button"
                        onClick={() => void handleGenerateBill(o)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-brand-50 text-brand-800 border border-brand-200 text-xs font-bold hover:bg-brand-100"
                        title="Generate Invoice"
                      >
                        <Receipt className="w-3.5 h-3.5" />
                        Bill
                      </button>
                    )}
                    {!["completed", "cancelled"].includes(o.status) && (
                      <button
                        type="button"
                        onClick={() => setCancelTarget(o)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-red-50 text-red-700 border border-red-200 text-xs font-bold hover:bg-red-100"
                        title="Cancel Order"
                      >
                        <XCircle className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {/* Manual Order Modal */}
      <Modal
        open={manualOpen}
        onClose={() => setManualOpen(false)}
        title="Create Manual / Walk-in Order"
        maxWidth="max-w-xl"
      >
        <form onSubmit={handleCreateManualOrder} className="space-y-4 text-sm">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-bold text-stone-600 mb-1">Table Number (optional)</label>
              <input
                type="number"
                min="1"
                value={manualTable}
                onChange={(e) => setManualTable(e.target.value)}
                placeholder="Leave blank for takeaway"
                className="w-full px-3 py-2 rounded-xl border border-cream-300"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-stone-600 mb-1">Guest Name (optional)</label>
              <input
                value={manualCustomer}
                onChange={(e) => setManualCustomer(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-cream-300"
              />
            </div>
          </div>

          <div className="max-h-64 overflow-y-auto space-y-2 border border-cream-200 rounded-xl p-2">
            {menuItems.map((m) => {
              const qty = manualCart.find((c) => c.id === m.id)?.qty || 0;
              return (
                <div key={m.id} className="flex items-center justify-between gap-2 px-2 py-1.5 rounded-lg hover:bg-cream-50">
                  <div>
                    <div className="font-semibold text-stone-800">{m.name}</div>
                    <div className="text-xs text-stone-500">{formatMoney(m.effective_price, currencySymbol)}</div>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => toggleManualItem(m.id, -1)}
                      className="w-7 h-7 rounded-lg bg-cream-200 font-bold"
                    >
                      -
                    </button>
                    <span className="w-5 text-center font-bold">{qty}</span>
                    <button
                      type="button"
                      onClick={() => toggleManualItem(m.id, 1)}
                      className="w-7 h-7 rounded-lg bg-brand-700 text-white font-bold"
                    >
                      +
                    </button>
                  </div>
                </div>
              );
            })}
          </div>

          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setManualOpen(false)} className="px-4 py-2 rounded-xl border border-cream-300 font-semibold">
              Cancel
            </button>
            <button type="submit" className="px-5 py-2 rounded-xl bg-accent-600 text-white font-bold">
              Place Order
            </button>
          </div>
        </form>
      </Modal>

      {/* Cancel Order Modal */}
      <Modal
        open={cancelTarget !== null}
        onClose={() => setCancelTarget(null)}
        title={`Cancel ${cancelTarget?.order_code || ""}`}
      >
        <div className="space-y-4">
          <input
            value={cancelReason}
            onChange={(e) => setCancelReason(e.target.value)}
            placeholder="Reason for cancellation"
            className="w-full px-3 py-2 rounded-xl border border-cream-300 text-sm"
          />
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setCancelTarget(null)} className="px-4 py-2 rounded-xl border border-cream-300 text-sm font-semibold">
              Keep Order
            </button>
            <button
              type="button"
              onClick={() => {
                if (cancelTarget) {
                  void handleStatusChange(cancelTarget.id, "cancelled", cancelReason);
                  setCancelTarget(null);
                }
              }}
              className="px-4 py-2 rounded-xl bg-red-600 text-white text-sm font-bold"
            >
              Confirm Cancel
            </button>
          </div>
        </div>
      </Modal>
    </div>
  );
};
