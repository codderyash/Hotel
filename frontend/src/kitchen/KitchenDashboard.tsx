import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  Volume2,
  VolumeX,
  Maximize2,
  Minimize2,
  Wifi,
  WifiOff,
  RefreshCw,
  LogOut,
  Bell,
  Smartphone,
  Sun,
} from "lucide-react";
import type { Order, OrderStatus, Restaurant, User, WaiterRequest } from "../types";
import { useI18n } from "../i18n";
import { apiRequest, getAuthToken } from "../services/api";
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
import { Modal } from "../components/Modal";
import { OrderBoard } from "../components/OrderBoard";

interface KitchenDashboardProps {
  user: User;
  onLogout: () => void;
  onToast: (type: "success" | "error" | "info", message: string) => void;
}

interface WakeLockSentinelLike {
  release: () => Promise<void>;
}

export const KitchenDashboard: React.FC<KitchenDashboardProps> = ({
  user,
  onLogout,
  onToast,
}) => {
  const { t } = useI18n();

  const [restaurant, setRestaurant] = useState<Restaurant | null>(null);
  const [orders, setOrders] = useState<Order[]>([]);
  const [requests, setRequests] = useState<WaiterRequest[]>([]);
  const soundState = useSoundAlertState();
  const soundEnabled = soundState !== "muted";
  const [wsConnected, setWsConnected] = useState(false);
  const [kitchenDevices, setKitchenDevices] = useState(1);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [installHelpOpen, setInstallHelpOpen] = useState(false);
  const [wakeActive, setWakeActive] = useState(false);
  const [busyOrderIds, setBusyOrderIds] = useState<Set<number>>(new Set());
  const [rejectTarget, setRejectTarget] = useState<Order | null>(null);
  const [rejectReason, setRejectReason] = useState("Item unavailable");

  const initialLoadedRef = useRef(false);
  const seenOrderIdsRef = useRef<Set<number>>(new Set());
  const seenRequestIdsRef = useRef<Set<number>>(new Set());
  const wakeLockRef = useRef<WakeLockSentinelLike | null>(null);

  const notifyNewOrderOnce = useCallback(
    (order: { id: number; table_number?: number | null; order_code?: string }) => {
      if (seenOrderIdsRef.current.has(order.id)) return;
      seenOrderIdsRef.current.add(order.id);
      if (!initialLoadedRef.current) return;
      announceNewOrder(order.id, order.table_number ?? null);
      const tbl = order.table_number ? `${t("common.table")} ${order.table_number}` : t("common.walkIn");
      onToast("info", `${t("owner.newOrderAlert")} ${tbl} (${order.order_code || ""})`);
    },
    [onToast, t]
  );

  const loadData = useCallback(async () => {
    try {
      const [liveOrders, reqs] = await Promise.all([
        apiRequest<Order[]>("/api/orders/kitchen/live"),
        apiRequest<WaiterRequest[]>("/api/requests?status=pending"),
      ]);
      const deduped = Array.from(new Map(liveOrders.map((o) => [o.id, o])).values());

      if (!initialLoadedRef.current) {
        deduped.forEach((o) => seenOrderIdsRef.current.add(o.id));
        reqs.forEach((r) => seenRequestIdsRef.current.add(r.id));
        syncPendingOrdersForAlerts(deduped, false);
        initialLoadedRef.current = true;
      } else {
        for (const o of deduped) {
          if (o.status === "placed" && !seenOrderIdsRef.current.has(o.id)) {
            notifyNewOrderOnce(o);
          } else {
            seenOrderIdsRef.current.add(o.id);
          }
        }
        syncPendingOrdersForAlerts(deduped, false);
        for (const r of reqs) {
          if (!seenRequestIdsRef.current.has(r.id)) {
            seenRequestIdsRef.current.add(r.id);
            announceWaiterRequest(r.table_number ?? null);
          }
        }
      }

      setOrders(deduped);
      setRequests(reqs);
    } catch (err) {
      onToast("error", err instanceof Error ? err.message : "Failed to load orders.");
    }
  }, [notifyNewOrderOnce, onToast]);

  useEffect(() => {
    void apiRequest<Restaurant>("/api/restaurant/public").then(setRestaurant).catch(() => {});
    void loadData();
  }, [loadData]);

  useEffect(() => {
    const token = getAuthToken();
    const isMobile = /Android|iPhone|iPad/i.test(navigator.userAgent);
    const deviceLabel = isMobile ? `${user.full_name} (Phone)` : `${user.full_name} (Screen)`;
    const wsQuery = new URLSearchParams({ device: deviceLabel });
    if (token) wsQuery.set("token", token);

    const ws = new ReconnectingWebSocket(
      `/ws/kitchen?${wsQuery.toString()}`,
      (msg) => {
        if (msg.event === "order_created") {
          const incoming = msg.data as unknown as Order;
          if (incoming && typeof incoming.id === "number") {
            notifyNewOrderOnce(incoming);
            setOrders((prev) =>
              prev.some((o) => o.id === incoming.id) ? prev : [...prev, incoming]
            );
          }
          void loadData();
        } else if (msg.event === "order_updated" || msg.event === "table_reset") {
          void loadData();
        } else if (msg.event === "waiter_request_created") {
          const req = msg.data as unknown as WaiterRequest;
          if (req && typeof req.id === "number" && !seenRequestIdsRef.current.has(req.id)) {
            seenRequestIdsRef.current.add(req.id);
            announceWaiterRequest(req.table_number ?? null);
          }
          void loadData();
        } else if (msg.event === "waiter_request_updated") {
          void loadData();
        } else if (msg.event === "kitchen_presence") {
          const count = Number((msg.data as { kitchen_connections?: number }).kitchen_connections || 1);
          setKitchenDevices(count);
        }
      },
      setWsConnected
    );

    const poll = window.setInterval(() => void loadData(), 8000);
    return () => {
      ws.close();
      window.clearInterval(poll);
    };
  }, [loadData, notifyNewOrderOnce, user.full_name]);

  useEffect(() => {
    return () => {
      void wakeLockRef.current?.release?.().catch(() => {});
    };
  }, []);

  const handleToggleSound = () => {
    if (soundState === "blocked") {
      unlockNotificationSound();
      onToast("success", "Voice alerts unlocked and active!");
    } else if (!getSoundEnabled()) {
      unlockNotificationSound();
      onToast("success", "Voice alerts enabled!");
    } else {
      persistSoundEnabled(false);
    }
  };

  const handleToggleWakeLock = async () => {
    const nav = navigator as unknown as {
      wakeLock?: { request: (type: "screen") => Promise<WakeLockSentinelLike> };
    };
    if (!nav.wakeLock) {
      onToast("info", "Set display sleep to 10 min / Never in phone Settings.");
      return;
    }
    try {
      if (wakeActive && wakeLockRef.current) {
        await wakeLockRef.current.release();
        wakeLockRef.current = null;
        setWakeActive(false);
      } else {
        wakeLockRef.current = await nav.wakeLock.request("screen");
        setWakeActive(true);
        onToast("success", "Screen wake lock enabled.");
      }
    } catch {
      onToast("info", "Keep your phone unlocked while using Kitchen Display.");
    }
  };

  const handleFullscreen = async () => {
    if (!document.fullscreenElement) {
      await document.documentElement.requestFullscreen?.();
      setIsFullscreen(true);
    } else {
      await document.exitFullscreen?.();
      setIsFullscreen(false);
    }
  };

  const handleUpdateStatus = async (orderId: number, status: OrderStatus, reason?: string) => {
    setBusyOrderIds((prev) => new Set(prev).add(orderId));
    try {
      const updated = await apiRequest<Order>(`/api/orders/${orderId}/status`, {
        method: "PATCH",
        body: JSON.stringify({ status, cancel_reason: reason }),
      });
      if (status !== "placed") stopOrderAlert(orderId);
      setOrders((prev) => prev.map((o) => (o.id === updated.id ? updated : o)));
      void loadData();
    } catch (err) {
      onToast(
        "error",
        err instanceof Error
          ? `Status update failed: ${err.message}`
          : "Status update failed. Original status kept."
      );
    } finally {
      setBusyOrderIds((prev) => {
        const next = new Set(prev);
        next.delete(orderId);
        return next;
      });
    }
  };

  const handleResolveRequest = async (id: number) => {
    await apiRequest(`/api/requests/${id}/status`, {
      method: "PATCH",
      body: JSON.stringify({ status: "resolved" }),
    });
    await loadData();
  };

  return (
    <div className="min-h-screen bg-stone-950 text-white flex flex-col">
      <header className="px-3 sm:px-4 py-3 bg-brand-900 border-b-4 border-accent-600 flex flex-wrap items-center justify-between gap-2">
        <BrandLogo
          restaurantName={restaurant?.name || "Shree Prasad Khanaval"}
          marathiName={restaurant?.tagline || "श्री प्रसाद खानावळ"}
          logoUrl={restaurant?.logo_url || null}
          dark
        />

        <div className="flex items-center gap-1.5 flex-wrap">
          <span
            className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-[11px] font-bold ${
              wsConnected
                ? "bg-emerald-900 text-emerald-200"
                : "bg-amber-900 text-amber-200"
            }`}
          >
            {wsConnected ? <Wifi className="w-3.5 h-3.5" /> : <WifiOff className="w-3.5 h-3.5" />}
            {wsConnected ? `${t("common.live")} (${kitchenDevices})` : t("common.syncing")}
          </span>

          <button
            type="button"
            onClick={handleToggleSound}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-extrabold ${
              soundEnabled
                ? "bg-accent-600 text-white"
                : "bg-amber-400 text-stone-950 animate-pulse"
            }`}
          >
            {soundEnabled ? <Volume2 className="w-4 h-4" /> : <VolumeX className="w-4 h-4" />}
            {soundEnabled ? t("kitchen.soundOn") : t("kitchen.enableSound")}
          </button>

          <button
            type="button"
            onClick={() => void handleToggleWakeLock()}
            className={`p-2 rounded-xl ${wakeActive ? "bg-emerald-700" : "bg-stone-800"}`}
            title={t("kitchen.keepAwake")}
          >
            <Sun className="w-4 h-4" />
          </button>

          <button
            type="button"
            onClick={() => setInstallHelpOpen(true)}
            className="p-2 rounded-xl bg-stone-800 hover:bg-stone-700"
            title={t("kitchen.addToPhone")}
          >
            <Smartphone className="w-4 h-4" />
          </button>

          <button
            type="button"
            onClick={() => void loadData()}
            className="p-2 rounded-xl bg-stone-800 hover:bg-stone-700"
            title={t("common.refresh")}
          >
            <RefreshCw className="w-4 h-4" />
          </button>

          <button
            type="button"
            onClick={() => void handleFullscreen()}
            className="hidden sm:inline-flex p-2 rounded-xl bg-stone-800 hover:bg-stone-700"
            title={t("kitchen.fullscreen")}
          >
            {isFullscreen ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}
          </button>

          <button
            type="button"
            onClick={onLogout}
            className="p-2 rounded-xl bg-stone-800 hover:bg-red-700"
            title={t("common.signOut")}
          >
            <LogOut className="w-4 h-4" />
          </button>

          <LanguageToggle dark />
        </div>
      </header>

      {!soundEnabled && (
        <div className="px-3 py-2 bg-amber-500/20 border-b border-amber-500/30 text-center text-xs font-semibold text-amber-200">
          {t("kitchen.soundBanner")}
        </div>
      )}

      {requests.length > 0 && (
        <div className="px-3 py-2 bg-accent-600/25 border-b border-accent-500/40 flex items-center gap-2 overflow-x-auto no-scrollbar">
          <Bell className="w-4 h-4 text-amber-300 shrink-0" />
          {requests.map((r) => (
            <button
              key={r.id}
              type="button"
              onClick={() => void handleResolveRequest(r.id)}
              className="px-3.5 py-1.5 rounded-full bg-accent-600 hover:bg-accent-700 text-xs font-extrabold shrink-0"
            >
              {t("common.table")} {r.table_number}: {r.request_type.replace("_", " ")} — {t("common.done")}
            </button>
          ))}
        </div>
      )}

      <main className="flex-1 p-3 sm:p-4 overflow-y-auto">
        <OrderBoard
          orders={orders}
          dark
          currencySymbol={restaurant?.currency_symbol || "₹"}
          delayedMinutes={restaurant?.delayed_order_minutes || 15}
          busyOrderIds={busyOrderIds}
          onAction={(order, nextStatus) => void handleUpdateStatus(order.id, nextStatus)}
          onReject={(order) => setRejectTarget(order)}
        />
      </main>

      <footer className="py-2 px-3 text-center text-[11px] text-stone-500 border-t border-stone-900">
        {t("common.poweredBy")}
      </footer>

      <Modal
        open={installHelpOpen}
        onClose={() => setInstallHelpOpen(false)}
        title={t("kitchen.addToPhone")}
      >
        <div className="space-y-3 text-sm text-stone-700">
          <div className="p-3 rounded-xl bg-cream-50 border border-cream-200">
            <div className="font-bold text-stone-900 mb-1">Android (Chrome)</div>
            <p className="text-xs">{t("kitchen.androidSteps")}</p>
          </div>
          <div className="p-3 rounded-xl bg-cream-50 border border-cream-200">
            <div className="font-bold text-stone-900 mb-1">iPhone (Safari)</div>
            <p className="text-xs">{t("kitchen.iphoneSteps")}</p>
          </div>
        </div>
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
                  void handleUpdateStatus(rejectTarget.id, "cancelled", rejectReason);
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
