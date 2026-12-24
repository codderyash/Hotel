import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Bell,
  ClipboardList,
  QrCode,
  UtensilsCrossed,
  IndianRupee,
  Volume2,
  VolumeX,
  Wifi,
  WifiOff,
  Plus,
  Minus,
  Receipt,
  Printer,
  LogOut,
  Download,
  Banknote,
  Pencil,
  RefreshCw,
} from "lucide-react";
import type {
  AnalyticsOverview,
  Category,
  Invoice,
  MenuItem,
  Order,
  OrderStatus,
  Restaurant,
  RestaurantTable,
  User,
  WaiterRequest,
} from "../types";
import { useI18n } from "../i18n";
import { apiRequest, downloadWithAuth, formatMoney } from "../services/api";
import { ReconnectingWebSocket } from "../services/ws";
import {
  announceNewOrder,
  announceWaiterRequest,
  getSoundEnabled,
  setSoundEnabled as persistSoundEnabled,
  stopOrderAlert,
  syncPendingOrdersForAlerts,
  unlockNotificationSound,
  useSoundAlertState,
} from "../services/sound";
import { BrandLogo } from "../components/BrandLogo";
import { LanguageToggle } from "../components/LanguageToggle";
import { VegBadge } from "../components/VegBadge";
import { Modal } from "../components/Modal";
import { OrderBoard } from "../components/OrderBoard";

interface OwnerAppProps {
  user: User;
  onLogout: () => void;
  onToast: (type: "success" | "error" | "info", message: string) => void;
}

type OwnerTab = "orders" | "tables" | "menu" | "today";

export const OwnerApp: React.FC<OwnerAppProps> = ({ user, onLogout, onToast }) => {
  const { t, itemName, catName } = useI18n();
  const [tab, setTab] = useState<OwnerTab>("orders");
  const [busyOrderIds, setBusyOrderIds] = useState<Set<number>>(new Set());
  const [rejectTarget, setRejectTarget] = useState<Order | null>(null);
  const [rejectReason, setRejectReason] = useState("");

  const [restaurant, setRestaurant] = useState<Restaurant | null>(null);
  const [orders, setOrders] = useState<Order[]>([]);
  const [requests, setRequests] = useState<WaiterRequest[]>([]);
  const [tables, setTables] = useState<RestaurantTable[]>([]);
  const [invoices, setInvoices] = useState<Invoice[]>([]);
  const [menuItems, setMenuItems] = useState<MenuItem[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [analytics, setAnalytics] = useState<AnalyticsOverview | null>(null);

  const soundState = useSoundAlertState();
  const soundEnabled = soundState !== "muted";
  const [wsConnected, setWsConnected] = useState(false);

  const initialLoadedRef = useRef(false);
  const seenOrderIdsRef = useRef<Set<number>>(new Set());
  const seenReqIdsRef = useRef<Set<number>>(new Set());

  const [takeOrderOpen, setTakeOrderOpen] = useState(false);
  const [manualTable, setManualTable] = useState<string>("");
  const [manualCart, setManualCart] = useState<Record<number, number>>({});
  const [manualSubmitting, setManualSubmitting] = useState(false);

  const [payInvoice, setPayInvoice] = useState<Invoice | null>(null);
  const [payMethod, setPayMethod] = useState<"cash" | "upi_manual" | "card_manual">("cash");
  const [printInvoice, setPrintInvoice] = useState<Invoice | null>(null);
  const [qrTable, setQrTable] = useState<RestaurantTable | null>(null);

  const [dishModalOpen, setDishModalOpen] = useState(false);
  const [editingDish, setEditingDish] = useState<MenuItem | null>(null);
  const [dishName, setDishName] = useState("");
  const [dishPrice, setDishPrice] = useState("");
  const [dishCat, setDishCat] = useState<number>(0);
  const [dishVeg, setDishVeg] = useState(true);

  const sym = restaurant?.currency_symbol || "₹";

  const loadAll = useCallback(async () => {
    try {
      const [rest, live, reqs, tbls, invs, menu, cats, ov] = await Promise.all([
        apiRequest<Restaurant>("/api/restaurant/public"),
        apiRequest<Order[]>("/api/orders/kitchen/live"),
        apiRequest<WaiterRequest[]>("/api/requests?status=pending"),
        apiRequest<RestaurantTable[]>("/api/tables"),
        apiRequest<Invoice[]>("/api/billing/invoices"),
        apiRequest<MenuItem[]>("/api/menu/items"),
        apiRequest<Category[]>("/api/menu/categories?include_inactive=true"),
        apiRequest<AnalyticsOverview>("/api/analytics/overview").catch(() => null),
      ]);

      const uniqueOrders = Array.from(new Map(live.map((o) => [o.id, o])).values());

      if (!initialLoadedRef.current) {
        uniqueOrders.forEach((o) => seenOrderIdsRef.current.add(o.id));
        reqs.forEach((r) => seenReqIdsRef.current.add(r.id));
        syncPendingOrdersForAlerts(uniqueOrders, false);
        initialLoadedRef.current = true;
      } else {
        for (const o of uniqueOrders) {
          if (o.status === "placed" && !seenOrderIdsRef.current.has(o.id)) {
            seenOrderIdsRef.current.add(o.id);
            announceNewOrder(o.id, o.table_number ?? null);
            onToast("info", o.table_number ? `${t("owner.newOrderAlert")} ${t("common.table")} ${o.table_number}` : t("owner.newOrderAlert"));
          } else {
            seenOrderIdsRef.current.add(o.id);
          }
        }
        syncPendingOrdersForAlerts(uniqueOrders, false);
        for (const r of reqs) {
          if (!seenReqIdsRef.current.has(r.id)) {
            seenReqIdsRef.current.add(r.id);
            announceWaiterRequest(r.table_number ?? null);
          }
        }
      }

      setRestaurant(rest);
      setOrders(uniqueOrders);
      setRequests(reqs);
      setTables(tbls);
      setInvoices(invs);
      setMenuItems(menu);
      setCategories(cats);
      if (ov) setAnalytics(ov);
    } catch (err) {
      onToast("error", err instanceof Error ? err.message : t("common.errorGeneric"));
    }
  }, [onToast, t]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  useEffect(() => {
    const ws = new ReconnectingWebSocket(
      "/ws/kitchen?device=OwnerHub",
      (msg) => {
        if (msg.event === "order_created") {
          const incoming = msg.data as unknown as Order;
          if (incoming && typeof incoming.id === "number" && !seenOrderIdsRef.current.has(incoming.id)) {
            seenOrderIdsRef.current.add(incoming.id);
            if (initialLoadedRef.current) {
              announceNewOrder(incoming.id, incoming.table_number ?? null);
              onToast("info", incoming.table_number ? `${t("owner.newOrderAlert")} ${t("common.table")} ${incoming.table_number}` : t("owner.newOrderAlert"));
            }
          }
          void loadAll();
        } else if (
          [
            "order_updated",
            "waiter_request_created",
            "waiter_request_updated",
            "invoice_updated",
            "table_reset",
          ].includes(msg.event)
        ) {
          if (msg.event === "waiter_request_created") {
            const tbl = (msg.data as { table_number?: number }).table_number ?? null;
            announceWaiterRequest(tbl);
          }
          void loadAll();
        }
      },
      setWsConnected
    );
    const poll = window.setInterval(() => void loadAll(), 10000);
    return () => {
      ws.close();
      window.clearInterval(poll);
    };
  }, [loadAll, onToast, t]);

  const handleToggleSound = () => {
    if (soundState === "blocked" || !getSoundEnabled()) {
      unlockNotificationSound();
      onToast("success", t("owner.soundEnabled"));
    } else {
      persistSoundEnabled(false);
    }
  };

  const handleStatus = async (orderId: number, status: OrderStatus, reason?: string) => {
    setBusyOrderIds((prev) => new Set(prev).add(orderId));
    try {
      const updated = await apiRequest<Order>(`/api/orders/${orderId}/status`, {
        method: "PATCH",
        body: JSON.stringify({ status, cancel_reason: reason }),
      });
      if (status !== "placed") stopOrderAlert(orderId);
      setOrders((prev) => prev.map((o) => (o.id === updated.id ? updated : o)));
      void loadAll();
    } catch (err) {
      onToast("error", err instanceof Error ? err.message : t("board.statusUpdateFailed"));
    } finally {
      setBusyOrderIds((prev) => {
        const next = new Set(prev);
        next.delete(orderId);
        return next;
      });
    }
  };

  const handleResolveReq = async (id: number) => {
    await apiRequest(`/api/requests/${id}/status`, {
      method: "PATCH",
      body: JSON.stringify({ status: "resolved" }),
    });
    await loadAll();
  };

  const handleCreateManualOrder = async () => {
    const items = Object.entries(manualCart)
      .filter(([, q]) => q > 0)
      .map(([id, quantity]) => ({ menu_item_id: Number(id), quantity }));
    if (items.length === 0) return;
    setManualSubmitting(true);
    try {
      await apiRequest("/api/orders/manual", {
        method: "POST",
        body: JSON.stringify({
          table_number: manualTable ? Number(manualTable) : undefined,
          items,
        }),
      });
      setManualCart({});
      setManualTable("");
      setTakeOrderOpen(false);
      setTab("orders");
      onToast("success", t("owner.orderAdded"));
      await loadAll();
    } catch (err) {
      onToast("error", err instanceof Error ? err.message : t("common.errorGeneric"));
    } finally {
      setManualSubmitting(false);
    }
  };

  const getTableInvoice = (tbl: RestaurantTable): Invoice | undefined => {
    if (!tbl.active_session_id) return undefined;
    return invoices.find((i) => i.table_session_id === tbl.active_session_id);
  };

  const handleMakeBill = async (tbl: RestaurantTable) => {
    if (!tbl.active_session_id) return;
    try {
      const inv = await apiRequest<Invoice>("/api/billing/invoices/generate", {
        method: "POST",
        body: JSON.stringify({ table_session_id: tbl.active_session_id }),
      });
      await loadAll();
      setPayInvoice(inv);
      setPayMethod("cash");
    } catch (err) {
      onToast("error", err instanceof Error ? err.message : t("common.errorGeneric"));
    }
  };

  const handleConfirmPaid = async () => {
    if (!payInvoice) return;
    try {
      const updated = await apiRequest<Invoice>(
        `/api/billing/invoices/${payInvoice.id}/payments`,
        {
          method: "POST",
          body: JSON.stringify({
            payment_method: payMethod,
            amount: Number(payInvoice.balance_due),
          }),
        }
      );
      setPayInvoice(null);
      setPrintInvoice(updated);
      onToast("success", t("common.paymentCompleted"));
      await loadAll();
    } catch (err) {
      onToast("error", err instanceof Error ? err.message : t("common.errorGeneric"));
    }
  };

  const handleToggleItem = async (item: MenuItem) => {
    await apiRequest(`/api/menu/items/${item.id}/availability`, { method: "PATCH" });
    await loadAll();
  };

  const openAddDish = () => {
    setEditingDish(null);
    setDishName("");
    setDishPrice("");
    setDishCat(categories[0]?.id || 0);
    setDishVeg(true);
    setDishModalOpen(true);
  };

  const openEditDish = (m: MenuItem) => {
    setEditingDish(m);
    setDishName(m.name);
    setDishPrice(String(m.price));
    setDishCat(m.category_id);
    setDishVeg(m.is_veg);
    setDishModalOpen(true);
  };

  const handleSaveDish = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      if (editingDish) {
        await apiRequest(`/api/menu/items/${editingDish.id}`, {
          method: "PUT",
          body: JSON.stringify({
            name: dishName.trim(),
            price: Number(dishPrice),
            category_id: Number(dishCat),
            is_veg: dishVeg,
          }),
        });
      } else {
        await apiRequest("/api/menu/items", {
          method: "POST",
          body: JSON.stringify({
            name: dishName.trim(),
            price: Number(dishPrice),
            category_id: Number(dishCat),
            is_veg: dishVeg,
            is_available: true,
          }),
        });
      }
      setDishModalOpen(false);
      onToast("success", editingDish ? t("owner.dishUpdated") : t("owner.dishAdded"));
      await loadAll();
    } catch (err) {
      onToast("error", err instanceof Error ? err.message : t("common.errorGeneric"));
    }
  };

  const newOrders = useMemo(
    () => orders.filter((o) => o.status === "placed"),
    [orders]
  );

  return (
    <div className="min-h-screen bg-cream-100 pb-24 flex flex-col">
      <header className="bg-brand-800 text-white sticky top-0 z-30 border-b-4 border-accent-600 shadow-sm">
        <div className="max-w-[1440px] mx-auto px-3 py-2.5 flex items-center justify-between gap-2 flex-wrap">
          <BrandLogo
            restaurantName={restaurant?.name || t("common.appName")}
            marathiName={restaurant?.tagline || t("common.marathiName")}
            logoUrl={restaurant?.logo_url || null}
            dark
          />

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={handleToggleSound}
              className={`p-2 rounded-xl font-bold ${
                soundEnabled ? "bg-accent-600 text-white" : "bg-amber-400 text-stone-950"
              }`}
              title={soundEnabled ? t("owner.soundOn") : t("owner.soundOff")}
            >
              {soundEnabled ? <Volume2 className="w-4 h-4" /> : <VolumeX className="w-4 h-4" />}
            </button>

            <span
              className={`p-2 rounded-xl ${
                wsConnected ? "bg-emerald-900 text-emerald-300" : "bg-amber-900 text-amber-300"
              }`}
              title={wsConnected ? t("common.live") : t("common.syncing")}
            >
              {wsConnected ? <Wifi className="w-4 h-4" /> : <WifiOff className="w-4 h-4" />}
            </span>

            <LanguageToggle dark />
          </div>
        </div>

        {requests.length > 0 && (
          <div className="bg-accent-600 px-3 py-2 flex items-center gap-2 overflow-x-auto no-scrollbar">
            <Bell className="w-4 h-4 text-white shrink-0 animate-bounce" />
            {requests.map((r) => (
              <button
                key={r.id}
                type="button"
                onClick={() => void handleResolveReq(r.id)}
                className="px-3 py-1 rounded-full bg-white text-accent-700 text-xs font-extrabold shrink-0"
              >
                {t("common.table")} {r.table_number}: {r.request_type === "request_bill" ? t("customer.requestBill") : t("customer.callWaiter")} • {t("common.done")}
              </button>
            ))}
          </div>
        )}
      </header>

      <main className={`${tab === "orders" ? "max-w-[1440px]" : "max-w-3xl"} w-full mx-auto px-3 sm:px-4 pt-4 flex-1`}>
        {tab === "orders" && (
          <div className="space-y-3">
            <div className="flex items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => setTakeOrderOpen(true)}
                className="flex-1 sm:flex-none sm:px-6 py-3 rounded-2xl bg-brand-700 hover:bg-brand-800 text-white font-extrabold text-sm shadow-sm flex items-center justify-center gap-1.5"
              >
                <Plus className="w-4 h-4" />
                {t("owner.takeOrder")}
              </button>
              <button
                type="button"
                onClick={() => void loadAll()}
                className="p-3 rounded-2xl bg-white border border-cream-300 text-stone-700 hover:bg-cream-50"
                title={t("common.refresh")}
              >
                <RefreshCw className="w-4 h-4" />
              </button>
            </div>

            <OrderBoard
              orders={orders}
              currencySymbol={sym}
              delayedMinutes={restaurant?.delayed_order_minutes || 15}
              busyOrderIds={busyOrderIds}
              onAction={(order, nextStatus) => void handleStatus(order.id, nextStatus)}
              onReject={(order) => setRejectTarget(order)}
            />
          </div>
        )}

        {tab === "tables" && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            {tables.map((tbl) => {
              const occupied = orders.some(
                (o) =>
                  o.table_number === tbl.table_number &&
                  ["placed", "accepted", "preparing", "ready", "served"].includes(o.status)
              );
              const inv = getTableInvoice(tbl);
              const payLabel =
                inv?.payment_status === "paid"
                  ? t("common.paid")
                  : inv || tbl.active_order_count > 0
                    ? t("common.unpaid")
                    : t("common.noBill");
              const payStyle =
                inv?.payment_status === "paid"
                  ? "bg-emerald-100 text-emerald-800"
                  : payLabel === t("common.unpaid")
                    ? "bg-amber-100 text-amber-800"
                    : "bg-stone-100 text-stone-500";

              return (
                <div
                  key={tbl.id}
                  className={`bg-white rounded-2xl border-2 p-4 shadow-card ${
                    occupied ? "border-accent-500" : "border-cream-200"
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <div className="font-black text-2xl text-stone-900">
                      {t("common.table")} {tbl.table_number}
                    </div>
                    <span
                      className={`px-3 py-1 rounded-full text-xs font-extrabold ${
                        occupied
                          ? "bg-accent-100 text-accent-700"
                          : "bg-emerald-50 text-emerald-800"
                      }`}
                    >
                      {occupied ? t("common.occupied") : t("common.free")}
                    </span>
                  </div>

                  <div className="mt-3 p-3 rounded-xl bg-cream-50 border border-cream-200 flex items-center justify-between text-sm">
                    <div>
                      <div className="text-xs text-stone-500">
                        {tbl.active_order_count} {t("owner.tabOrders")}
                      </div>
                      <div className="font-black text-lg text-brand-800">
                        {formatMoney(tbl.active_session_total, sym)}
                      </div>
                    </div>
                    <span className={`px-2.5 py-1 rounded-full text-xs font-bold ${payStyle}`}>
                      {payLabel}
                    </span>
                  </div>

                  <div className="mt-3 grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => setQrTable(tbl)}
                      className="py-2.5 rounded-xl bg-brand-700 hover:bg-brand-800 text-white text-xs font-bold flex items-center justify-center gap-1"
                    >
                      <QrCode className="w-4 h-4" />
                      {t("owner.qr")}
                    </button>
                    <a
                      href={`/menu?table=${tbl.table_number}&token=${tbl.qr_token}`}
                      target="_blank"
                      rel="noreferrer"
                      className="py-2.5 rounded-xl bg-cream-200 hover:bg-cream-300 text-stone-800 text-xs font-bold flex items-center justify-center gap-1"
                    >
                      <UtensilsCrossed className="w-4 h-4" />
                      {t("owner.tabMenu")}
                    </a>
                    {tbl.active_order_count > 0 && inv?.payment_status !== "paid" && (
                      <button
                        type="button"
                        onClick={() => void handleMakeBill(tbl)}
                        className={`py-2.5 rounded-xl bg-accent-600 text-white text-xs font-extrabold flex items-center justify-center gap-1 ${
                          inv ? "" : "col-span-2"
                        }`}
                      >
                        <Receipt className="w-4 h-4" />
                        {inv ? t("owner.markPaid") : t("owner.makeBill")}
                      </button>
                    )}
                    {inv && (
                      <button
                        type="button"
                        onClick={() => setPrintInvoice(inv)}
                        className="py-2.5 rounded-xl bg-white border border-cream-300 text-stone-800 text-xs font-bold flex items-center justify-center gap-1"
                      >
                        <Printer className="w-4 h-4" />
                        {t("owner.viewBill")}
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {tab === "menu" && (
          <div className="space-y-3">
            <button
              type="button"
              onClick={openAddDish}
              className="w-full py-3 rounded-2xl bg-accent-600 text-white font-extrabold text-sm shadow-sm flex items-center justify-center gap-1.5"
            >
              <Plus className="w-4 h-4" />
              {t("owner.addDish")}
            </button>

            <div className="space-y-2">
              {menuItems.map((m) => (
                <div
                  key={m.id}
                  className={`bg-white rounded-2xl border border-cream-200 p-3 flex items-center justify-between gap-2 ${
                    !m.is_available ? "opacity-65" : ""
                  }`}
                >
                  <div className="flex items-center gap-2.5 min-w-0 flex-1">
                    <VegBadge isVeg={m.is_veg} />
                    <div className="min-w-0">
                      <div className="font-bold text-stone-900 text-sm truncate">
                        {itemName(m)}
                      </div>
                      <div className="text-xs font-extrabold text-brand-800">
                        {Number(m.price) <= 0 ? (
                          <span className="text-amber-800">APS • किंमत विचारा / Ask</span>
                        ) : (
                          formatMoney(m.effective_price, sym)
                        )}
                      </div>
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => openEditDish(m)}
                      className="p-2 rounded-xl bg-cream-100 text-stone-700"
                      title={t("common.edit")}
                    >
                      <Pencil className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleToggleItem(m)}
                      className={`min-w-[68px] py-2 px-2.5 rounded-xl text-xs font-black ${
                        m.is_available
                          ? "bg-emerald-700 text-white"
                          : "bg-red-100 text-red-700 border border-red-200"
                      }`}
                    >
                      {m.is_available ? t("common.on") : t("common.off")}
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {tab === "today" && (
          <div className="space-y-4">
            <div className="bg-brand-800 text-white rounded-3xl p-6 text-center shadow-soft border-b-4 border-accent-600">
              <div className="text-xs font-bold uppercase tracking-wider text-emerald-200">
                {t("owner.todayCollection")}
              </div>
              <div className="text-4xl font-black mt-1">
                {formatMoney(analytics?.kpis.today_revenue ?? 0, sym)}
              </div>
              <div className="grid grid-cols-3 gap-2 mt-5 text-xs">
                <div className="bg-white/10 rounded-xl p-2.5">
                  <div className="text-emerald-200">{t("owner.ordersToday")}</div>
                  <div className="font-black text-lg">{analytics?.kpis.today_orders ?? 0}</div>
                </div>
                <div className="bg-white/10 rounded-xl p-2.5">
                  <div className="text-emerald-200">{t("owner.busyTables")}</div>
                  <div className="font-black text-lg">
                    {analytics?.kpis.active_tables ?? 0}/{tables.length}
                  </div>
                </div>
                <div className="bg-white/10 rounded-xl p-2.5">
                  <div className="text-emerald-200">{t("common.pending")}</div>
                  <div className="font-black text-lg">{analytics?.kpis.pending_orders ?? 0}</div>
                </div>
              </div>
            </div>

            <div className="space-y-2.5">
              <button
                type="button"
                onClick={() =>
                  void downloadWithAuth(
                    "/api/billing/export-csv",
                    "shree_prasad_sales.csv"
                  ).then(() => onToast("success", t("common.done")))
                }
                className="w-full py-3.5 px-4 rounded-2xl bg-white border border-cream-300 text-stone-800 font-bold text-sm flex items-center justify-center gap-2"
              >
                <Download className="w-4 h-4 text-brand-700" />
                {t("owner.exportCsv")}
              </button>

              <a
                href="/admin"
                className="w-full py-3.5 px-4 rounded-2xl bg-white border border-cream-300 text-stone-800 font-bold text-sm flex items-center justify-center gap-2"
              >
                {t("owner.fullSettings")}
              </a>

              <button
                type="button"
                onClick={onLogout}
                className="w-full py-3.5 px-4 rounded-2xl bg-red-50 border border-red-200 text-red-700 font-bold text-sm flex items-center justify-center gap-2"
              >
                <LogOut className="w-4 h-4" />
                {t("common.signOut")} ({user.full_name})
              </button>
            </div>

            <div className="text-center text-xs text-stone-400 pt-2">
              {t("common.poweredBy")}
            </div>
          </div>
        )}
      </main>

      <nav className="fixed bottom-0 left-0 right-0 z-30 bg-brand-900 text-white border-t-2 border-accent-600 grid grid-cols-4 shadow-2xl no-print pb-[env(safe-area-inset-bottom)]">
        {(
          [
            { id: "orders", label: t("owner.tabOrders"), icon: ClipboardList, badge: newOrders.length },
            { id: "tables", label: t("owner.tabTables"), icon: QrCode, badge: 0 },
            { id: "menu", label: t("owner.tabMenu"), icon: UtensilsCrossed, badge: 0 },
            { id: "today", label: t("owner.tabToday"), icon: IndianRupee, badge: 0 },
          ] as const
        ).map((item) => {
          const Icon = item.icon;
          const active = tab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id)}
              className={`relative flex flex-col items-center justify-center py-2.5 px-1 text-[11px] font-bold transition ${
                active ? "text-amber-300 bg-white/10" : "text-emerald-100/75"
              }`}
            >
              <Icon className="w-5 h-5 mb-0.5" />
              <span>{item.label}</span>
              {item.badge > 0 && (
                <span className="absolute top-1.5 right-[calc(50%-22px)] min-w-[18px] h-[18px] rounded-full bg-accent-600 text-white text-[10px] font-black flex items-center justify-center px-1">
                  {item.badge}
                </span>
              )}
            </button>
          );
        })}
      </nav>

      <Modal
        open={takeOrderOpen}
        onClose={() => setTakeOrderOpen(false)}
        title={t("owner.takeOrder")}
      >
        <div className="space-y-3 text-sm">
          <div className="grid grid-cols-3 sm:grid-cols-5 gap-1.5">
            <button
              type="button"
              onClick={() => setManualTable("")}
              className={`py-2 rounded-lg text-[11px] font-bold border ${
                manualTable === "" ? "bg-brand-700 text-white" : "bg-cream-50 text-stone-700"
              }`}
            >
              {t("common.parcel")}
            </button>
            {[1, 2, 3, 4].map((n) => (
              <button
                key={n}
                type="button"
                onClick={() => setManualTable(String(n))}
                className={`py-2 rounded-lg text-xs font-extrabold border ${
                  manualTable === String(n) ? "bg-accent-600 text-white" : "bg-cream-50 text-stone-800"
                }`}
              >
                {n}
              </button>
            ))}
          </div>

          <div className="max-h-72 overflow-y-auto divide-y divide-cream-200 border border-cream-200 rounded-xl px-2">
            {menuItems
              .filter((m) => m.is_available)
              .map((m) => {
                const qty = manualCart[m.id] || 0;
                return (
                  <div key={m.id} className="py-2 flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <div className="font-bold text-stone-900 truncate">{itemName(m)}</div>
                      <div className="text-xs text-brand-800 font-semibold">
                        {formatMoney(m.effective_price, sym)}
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() =>
                          setManualCart((p) => ({ ...p, [m.id]: Math.max(0, (p[m.id] || 0) - 1) }))
                        }
                        className="w-8 h-8 rounded-lg bg-cream-200 font-bold flex items-center justify-center"
                      >
                        <Minus className="w-4 h-4" />
                      </button>
                      <span className="w-6 text-center font-black">{qty}</span>
                      <button
                        type="button"
                        onClick={() =>
                          setManualCart((p) => ({ ...p, [m.id]: (p[m.id] || 0) + 1 }))
                        }
                        className="w-8 h-8 rounded-lg bg-brand-700 text-white font-bold flex items-center justify-center"
                      >
                        <Plus className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                );
              })}
          </div>

          <button
            type="button"
            disabled={manualSubmitting}
            onClick={() => void handleCreateManualOrder()}
            className="w-full py-3.5 rounded-xl bg-accent-600 text-white font-extrabold text-base"
          >
            {manualSubmitting ? t("common.loading") : t("customer.placeOrder")}
          </button>
        </div>
      </Modal>

      <Modal
        open={payInvoice !== null}
        onClose={() => setPayInvoice(null)}
        title={`${t("owner.collectPayment")} — ${formatMoney(payInvoice?.balance_due, sym)}`}
      >
        <div className="space-y-4">
          <div className="grid grid-cols-3 gap-2">
            {(
              [
                { id: "cash", label: t("common.cash") },
                { id: "upi_manual", label: t("common.upi") },
                { id: "card_manual", label: t("common.card") },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setPayMethod(opt.id)}
                className={`py-3 rounded-xl font-extrabold text-sm border-2 ${
                  payMethod === opt.id
                    ? "bg-brand-700 text-white border-brand-700"
                    : "bg-cream-50 text-stone-700 border-cream-200"
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
          <p className="text-xs text-stone-500">{t("owner.verifyExternalPay")}</p>
          <button
            type="button"
            onClick={() => void handleConfirmPaid()}
            className="w-full py-3.5 rounded-xl bg-accent-600 text-white font-extrabold text-base flex items-center justify-center gap-2"
          >
            <Banknote className="w-5 h-5" />
            {t("owner.confirmPaid")}
          </button>
        </div>
      </Modal>

      <Modal
        open={printInvoice !== null}
        onClose={() => setPrintInvoice(null)}
        title={t("owner.viewBill")}
        maxWidth="max-w-sm"
      >
        {printInvoice && (
          <div className="space-y-3">
            <div className="border border-stone-300 rounded-xl p-4 font-mono text-xs space-y-2 bg-white">
              <div className="text-center border-b border-dashed border-stone-300 pb-2">
                <img
                  src={restaurant?.logo_url || "/uploads/logos/shree-prasad-logo.png"}
                  alt="logo"
                  className="w-11 h-11 object-contain mx-auto mb-1"
                />
                <div className="font-bold text-sm">{restaurant?.name}</div>
                <div className="text-stone-700 font-semibold">{restaurant?.tagline}</div>
              </div>
              <div className="flex justify-between">
                <span>{printInvoice.invoice_number}</span>
                <span>{printInvoice.table_number ? `${t("common.table")} ${printInvoice.table_number}` : t("common.parcel")}</span>
              </div>
              <div className="border-t border-b border-dashed border-stone-300 py-2 space-y-1">
                {printInvoice.line_items.map((item) => (
                  <div key={item.id} className="flex justify-between">
                    <span>{item.quantity}x {itemName(item.item_name_snapshot)}</span>
                    <span>{formatMoney(item.line_total, sym)}</span>
                  </div>
                ))}
              </div>
              <div className="flex justify-between font-bold text-sm">
                <span>{t("common.totalAmount")}</span>
                <span>{formatMoney(printInvoice.total_amount, sym)}</span>
              </div>
              <div className="text-center text-[10px] text-stone-500 pt-1">
                {printInvoice.payment_status === "paid" ? t("common.paymentCompleted") : t("common.unpaid")} • {t("common.poweredBy")}
              </div>
            </div>
            <button
              type="button"
              onClick={() => window.print()}
              className="w-full py-3 rounded-xl bg-brand-700 text-white font-bold text-sm no-print"
            >
              {t("owner.printBill")}
            </button>
          </div>
        )}
      </Modal>

      <Modal
        open={qrTable !== null}
        onClose={() => setQrTable(null)}
        title={qrTable ? `${t("common.table")} ${qrTable.table_number} ${t("owner.qr")}` : ""}
        maxWidth="max-w-sm"
      >
        {qrTable && (
          <div className="text-center space-y-3">
            <img
              src={`${qrTable.qr_image_path}?t=${Date.now()}`}
              alt="Table QR"
              className="w-60 mx-auto rounded-2xl border border-cream-200"
            />
            <a
              href={`/api/tables/${qrTable.id}/qr-download`}
              className="inline-flex items-center justify-center gap-1.5 w-full py-2.5 rounded-xl bg-brand-700 text-white text-xs font-bold"
            >
              <Download className="w-4 h-4" /> {t("owner.downloadPng")}
            </a>
          </div>
        )}
      </Modal>

      <Modal
        open={dishModalOpen}
        onClose={() => setDishModalOpen(false)}
        title={editingDish ? t("owner.editDish") : t("owner.addDish")}
      >
        <form onSubmit={handleSaveDish} className="space-y-3 text-sm">
          <input
            required
            placeholder={t("owner.dishName")}
            value={dishName}
            onChange={(e) => setDishName(e.target.value)}
            className="w-full px-3 py-2.5 rounded-xl border border-cream-300"
          />
          <input
            required
            type="number"
            step="0.01"
            min="0"
            placeholder={t("owner.dishPrice")}
            value={dishPrice}
            onChange={(e) => setDishPrice(e.target.value)}
            className="w-full px-3 py-2.5 rounded-xl border border-cream-300"
          />
          <select
            value={dishCat}
            onChange={(e) => setDishCat(Number(e.target.value))}
            className="w-full px-3 py-2.5 rounded-xl border border-cream-300 bg-white"
          >
            {categories.map((c) => (
              <option key={c.id} value={c.id}>{catName(c)}</option>
            ))}
          </select>
          <label className="inline-flex items-center gap-2 font-bold text-xs text-stone-700">
            <input type="checkbox" checked={dishVeg} onChange={(e) => setDishVeg(e.target.checked)} />
            {t("owner.vegetarian")}
          </label>
          <button
            type="submit"
            className="w-full py-3 rounded-xl bg-brand-700 text-white font-extrabold"
          >
            {t("common.save")}
          </button>
        </form>
      </Modal>

      <Modal
        open={rejectTarget !== null}
        onClose={() => setRejectTarget(null)}
        title={`${t("board.reject")} ${rejectTarget?.order_code || ""}`}
      >
        <div className="space-y-4">
          <input
            type="text"
            value={rejectReason}
            onChange={(e) => setRejectReason(e.target.value)}
            placeholder={t("board.rejectReason")}
            className="w-full px-3 py-2.5 rounded-xl border border-cream-300 text-sm"
          />
          <div className="flex gap-2 justify-end">
            <button
              type="button"
              onClick={() => setRejectTarget(null)}
              className="px-4 py-2 rounded-xl border border-cream-300 text-sm font-semibold text-stone-700"
            >
              {t("common.cancel")}
            </button>
            <button
              type="button"
              onClick={() => {
                if (rejectTarget) {
                  void handleStatus(rejectTarget.id, "cancelled", rejectReason || t("board.reject"));
                  setRejectTarget(null);
                }
              }}
              className="px-4 py-2 rounded-xl bg-red-600 hover:bg-red-700 text-white text-sm font-bold"
            >
              {t("board.confirmReject")}
            </button>
          </div>
        </div>
      </Modal>
    </div>
  );
};
