import React, { useEffect, useState } from "react";
import {
  LayoutDashboard,
  UtensilsCrossed,
  QrCode,
  ClipboardList,
  Receipt,
  Bell,
  Settings,
  LogOut,
  ChefHat,
  Building2,
  Wifi,
  WifiOff,
  Smartphone,
  Download,
  Volume2,
  VolumeX,
  Menu,
  X,
} from "lucide-react";
import type { Restaurant, User } from "../types";
import { apiRequest } from "../services/api";
import { ReconnectingWebSocket } from "../services/ws";
import {
  announceNewOrder,
  announceWaiterRequest,
  getSoundEnabled,
  setSoundEnabled as persistSoundEnabled,
  syncPendingOrdersForAlerts,
  unlockNotificationSound,
  useSoundAlertState,
} from "../services/sound";
import { BrandLogo } from "../components/BrandLogo";
import { LanguageToggle } from "../components/LanguageToggle";
import { Modal } from "../components/Modal";
import { useI18n } from "../i18n";
import { OverviewPage } from "./OverviewPage";
import { MenuManagement } from "./MenuManagement";
import { TableManagement } from "./TableManagement";
import { OrderManagement } from "./OrderManagement";
import { BillingManagement } from "./BillingManagement";
import { WaiterRequestsPage } from "./WaiterRequestsPage";
import { SettingsPage } from "./SettingsPage";
import { SuperAdminPage } from "./SuperAdminPage";

type AdminPage =
  | "overview"
  | "menu"
  | "tables"
  | "orders"
  | "billing"
  | "requests"
  | "settings"
  | "saas";

interface AdminLayoutProps {
  user: User;
  onLogout: () => void;
  onToast: (type: "success" | "error" | "info", message: string) => void;
}

export const AdminLayout: React.FC<AdminLayoutProps> = ({ user, onLogout, onToast }) => {
  const { t } = useI18n();
  const [page, setPage] = useState<AdminPage>("overview");
  const [restaurant, setRestaurant] = useState<Restaurant | null>(null);
  const [wsConnected, setWsConnected] = useState(false);
  const [kitchenDevices, setKitchenDevices] = useState(0);
  const [refreshSignal, setRefreshSignal] = useState(0);
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const soundState = useSoundAlertState();
  const soundEnabled = soundState !== "muted";
  const [installHelpOpen, setInstallHelpOpen] = useState(false);
  const [deferredPrompt, setDeferredPrompt] = useState<{
    prompt: () => Promise<void>;
    userChoice: Promise<{ outcome: string }>;
  } | null>(null);

  useEffect(() => {
    const handler = (e: Event) => {
      e.preventDefault();
      setDeferredPrompt(e as unknown as {
        prompt: () => Promise<void>;
        userChoice: Promise<{ outcome: string }>;
      });
    };
    window.addEventListener("beforeinstallprompt", handler);
    return () => window.removeEventListener("beforeinstallprompt", handler);
  }, []);

  const handleInstallApp = async () => {
    if (deferredPrompt) {
      await deferredPrompt.prompt();
      const res = await deferredPrompt.userChoice;
      if (res.outcome === "accepted") {
        onToast("success", "SP Admin App installed on your phone!");
      }
      setDeferredPrompt(null);
      return;
    }
    setInstallHelpOpen(true);
  };

  const handleToggleSound = () => {
    if (soundState === "blocked" || !getSoundEnabled()) {
      unlockNotificationSound();
      onToast("success", "Order voice alerts enabled on this device.");
    } else {
      persistSoundEnabled(false);
    }
  };

  useEffect(() => {
    void apiRequest<Restaurant>("/api/restaurant/public").then(setRestaurant);
    // Keep unacknowledged repeat alerts synced across Admin pages too
    const sync = () => {
      void apiRequest<Array<{ id: number; status: string; table_number?: number | null }>>(
        "/api/orders/kitchen/live"
      )
        .then((list) => syncPendingOrdersForAlerts(list, false))
        .catch(() => {});
    };
    sync();
    const id = window.setInterval(sync, 12000);
    return () => window.clearInterval(id);
  }, []);

  useEffect(() => {
    const ws = new ReconnectingWebSocket(
      "/ws/admin",
      (msg) => {
        if (msg.event === "kitchen_presence") {
          const count = Number((msg.data as { kitchen_connections?: number }).kitchen_connections || 0);
          setKitchenDevices(count);
          return;
        }
        if (
          [
            "order_created",
            "order_updated",
            "waiter_request_created",
            "waiter_request_updated",
            "invoice_updated",
            "table_reset",
          ].includes(msg.event)
        ) {
          setRefreshSignal((s) => s + 1);
          if (msg.event === "order_created") {
            const ord = msg.data as { id?: number; table_number?: number | null };
            if (typeof ord.id === "number") {
              announceNewOrder(ord.id, ord.table_number ?? null);
            }
            const tbl = ord.table_number ? `Table ${ord.table_number}` : "Walk-in";
            onToast("info", `New order received from ${tbl}!`);
          } else if (msg.event === "order_updated") {
            void apiRequest<Array<{ id: number; status: string; table_number?: number | null }>>(
              "/api/orders/kitchen/live"
            )
              .then((list) => syncPendingOrdersForAlerts(list, false))
              .catch(() => {});
          } else if (msg.event === "waiter_request_created") {
            const tbl = (msg.data as { table_number?: number }).table_number;
            announceWaiterRequest(tbl ?? null);
            onToast("info", `New customer request from Table ${tbl ?? ""}!`);
          }
        }
      },
      setWsConnected
    );
    return () => ws.close();
  }, [onToast]);

  const navItems: { id: AdminPage; label: string; icon: React.FC<{ className?: string }> }[] = [
    { id: "overview", label: t("admin.overview"), icon: LayoutDashboard },
    { id: "orders", label: t("admin.orders"), icon: ClipboardList },
    { id: "menu", label: t("admin.menu"), icon: UtensilsCrossed },
    { id: "tables", label: t("admin.tables"), icon: QrCode },
    { id: "billing", label: t("admin.billing"), icon: Receipt },
    { id: "requests", label: t("admin.requests"), icon: Bell },
    { id: "settings", label: t("admin.settings"), icon: Settings },
  ];

  if (user.role === "super_admin") {
    navItems.push({ id: "saas", label: t("admin.saas"), icon: Building2 });
  }

  const currencySymbol = restaurant?.currency_symbol || "₹";

  return (
    <div className="min-h-screen bg-cream-100 flex">
      {/* Mobile Sidebar Backdrop */}
      {sidebarOpen && (
        <div
          className="fixed inset-0 z-30 bg-stone-900/50 lg:hidden"
          onClick={() => setSidebarOpen(false)}
        />
      )}

      {/* Sidebar */}
      <aside
        className={`fixed lg:static inset-y-0 left-0 z-40 w-64 bg-brand-900 text-white flex flex-col transition-transform no-print ${
          sidebarOpen ? "translate-x-0" : "-translate-x-full lg:translate-x-0"
        }`}
      >
        <div className="px-5 py-5 border-b border-white/10 flex items-center justify-between">
          <BrandLogo
            restaurantName={restaurant?.name || "Shree Prasad Khanaval"}
            marathiName={restaurant?.tagline || "श्री प्रसाद खानावळ"}
            logoUrl={restaurant?.logo_url || null}
            dark
          />
          <button
            type="button"
            className="lg:hidden p-1 text-emerald-100"
            onClick={() => setSidebarOpen(false)}
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <nav className="flex-1 px-3 py-4 space-y-1 overflow-y-auto">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = page === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  setPage(item.id);
                  setSidebarOpen(false);
                }}
                className={`w-full flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm font-semibold transition ${
                  active
                    ? "bg-accent-600 text-white shadow-sm"
                    : "text-emerald-100/80 hover:bg-white/10 hover:text-white"
                }`}
              >
                <Icon className="w-5 h-5" />
                {item.label}
              </button>
            );
          })}

          <div className="pt-4 mt-4 border-t border-white/10 space-y-1">
            <a
              href="/kitchen"
              className="w-full flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm font-semibold text-emerald-100/80 hover:bg-white/10 hover:text-white"
            >
              <ChefHat className="w-5 h-5" />
              {t("admin.openKitchen")}
            </a>
            <a
              href="/owner"
              className="w-full flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm font-semibold text-amber-200 hover:bg-white/10 hover:text-white"
            >
              <Smartphone className="w-5 h-5" />
              {t("admin.openOwner")}
            </a>
          </div>
        </nav>

        <div className="p-4 border-t border-white/10 text-xs">
          <div className="font-bold text-white truncate">{user.full_name}</div>
          <div className="text-emerald-200/70 capitalize mb-3">{user.role.replace("_", " ")}</div>
          <button
            type="button"
            onClick={onLogout}
            className="w-full flex items-center justify-center gap-2 py-2 rounded-xl bg-white/10 hover:bg-red-600/80 text-white font-bold transition"
          >
            <LogOut className="w-4 h-4" />
            {t("common.signOut")}
          </button>
        </div>
      </aside>

      {/* Main Content */}
      <div className="flex-1 min-w-0 flex flex-col">
        <header className="bg-white border-b border-cream-200 px-4 sm:px-6 py-3.5 flex items-center justify-between gap-3 sticky top-0 z-20 no-print">
          <div className="flex items-center gap-3">
            <button
              type="button"
              className="lg:hidden p-2 rounded-xl bg-cream-100 text-stone-700"
              onClick={() => setSidebarOpen(true)}
            >
              <Menu className="w-5 h-5" />
            </button>
            <div>
              <h1 className="font-extrabold text-stone-900 text-lg leading-tight">
                {navItems.find((n) => n.id === page)?.label}
              </h1>
              <p className="text-xs text-stone-500">
                {restaurant?.name || "Shree Prasad Khanaval"} • {restaurant?.tagline || "श्री प्रसाद खानावळ"}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2">
            <button
              type="button"
              onClick={handleToggleSound}
              className={`p-2 rounded-xl border text-xs font-bold transition ${
                soundEnabled
                  ? "bg-accent-600 text-white border-accent-600"
                  : "bg-cream-100 text-stone-700 border-cream-200 hover:bg-cream-200"
              }`}
              title={soundEnabled ? "Sound Alerts On" : "Enable Order Sound Alerts"}
            >
              {soundEnabled ? <Volume2 className="w-4 h-4" /> : <VolumeX className="w-4 h-4" />}
            </button>

            <button
              type="button"
              onClick={() => void handleInstallApp()}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-brand-700 hover:bg-brand-800 text-white text-xs font-bold"
              title="Install SP Admin App on Phone"
            >
              <Download className="w-3.5 h-3.5" />
              <span className="hidden xs:inline sm:inline">{t("admin.installApp")}</span>
            </button>

            <span
              className={`hidden sm:inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold border ${
                kitchenDevices > 0
                  ? "bg-emerald-50 text-emerald-800 border-emerald-200"
                  : "bg-stone-100 text-stone-500 border-stone-200"
              }`}
            >
              <Smartphone className="w-3.5 h-3.5" />
              {kitchenDevices} {t("admin.kitchenDevices")}
            </span>
            <span
              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-bold border ${
                wsConnected
                  ? "bg-emerald-50 text-emerald-800 border-emerald-200"
                  : "bg-amber-50 text-amber-800 border-amber-200"
              }`}
            >
              {wsConnected ? <Wifi className="w-3.5 h-3.5" /> : <WifiOff className="w-3.5 h-3.5" />}
              <span className="hidden sm:inline">{wsConnected ? t("admin.liveConnected") : t("admin.reconnecting")}</span>
            </span>

            <LanguageToggle />
          </div>
        </header>

        <main className="p-3 sm:p-6 pb-24 lg:pb-6 flex-1 max-w-7xl w-full mx-auto">
          {page === "overview" && (
            <OverviewPage currencySymbol={currencySymbol} refreshSignal={refreshSignal} />
          )}
          {page === "menu" && (
            <MenuManagement currencySymbol={currencySymbol} onToast={onToast} />
          )}
          {page === "tables" && (
            <TableManagement currencySymbol={currencySymbol} onToast={onToast} />
          )}
          {page === "orders" && (
            <OrderManagement
              currencySymbol={currencySymbol}
              refreshSignal={refreshSignal}
              onToast={onToast}
              onGoToBilling={() => setPage("billing")}
            />
          )}
          {page === "billing" && restaurant && (
            <BillingManagement restaurant={restaurant} onToast={onToast} />
          )}
          {page === "requests" && (
            <WaiterRequestsPage refreshSignal={refreshSignal} onToast={onToast} />
          )}
          {page === "settings" && restaurant && (
            <SettingsPage
              restaurant={restaurant}
              onUpdated={setRestaurant}
              onToast={onToast}
            />
          )}
          {page === "saas" && <SuperAdminPage onToast={onToast} />}
        </main>
        <footer className="py-3 pb-20 lg:pb-3 text-center text-xs text-stone-400 border-t border-cream-200 no-print">
          Powered by ScanServe
        </footer>

        {/* Thumb-friendly Bottom Navigation Bar for Owner's Smartphone */}
        <nav className="lg:hidden fixed bottom-0 left-0 right-0 z-30 bg-brand-900 text-white border-t-2 border-accent-600 grid grid-cols-5 no-print shadow-2xl pb-[env(safe-area-inset-bottom)]">
          {[
            { id: "overview" as AdminPage, label: t("admin.home"), icon: LayoutDashboard },
            { id: "orders" as AdminPage, label: t("admin.orders"), icon: ClipboardList },
            { id: "tables" as AdminPage, label: t("common.table"), icon: QrCode },
            { id: "menu" as AdminPage, label: t("owner.tabMenu"), icon: UtensilsCrossed },
            { id: "billing" as AdminPage, label: t("admin.bills"), icon: Receipt },
          ].map((item) => {
            const Icon = item.icon;
            const active = page === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setPage(item.id)}
                className={`flex flex-col items-center justify-center py-2.5 px-1 text-[10px] font-bold transition ${
                  active ? "text-amber-300 bg-white/10" : "text-emerald-100/75"
                }`}
              >
                <Icon className="w-5 h-5 mb-0.5 shrink-0" />
                <span className="truncate max-w-full">{item.label}</span>
              </button>
            );
          })}
        </nav>

        <Modal
          open={installHelpOpen}
          onClose={() => setInstallHelpOpen(false)}
          title="Install SP Admin App on Your Phone"
        >
          <div className="space-y-3 text-sm text-stone-700">
            <div className="p-3 rounded-xl bg-cream-50 border border-cream-200">
              <div className="font-bold text-stone-900 mb-1">Android (Chrome)</div>
              <p className="text-xs">
                Tap the <strong>⋮ menu</strong> (top-right) → <strong>Install app</strong> or <strong>Add to Home screen</strong> → <strong>Install</strong>.
              </p>
            </div>
            <div className="p-3 rounded-xl bg-cream-50 border border-cream-200">
              <div className="font-bold text-stone-900 mb-1">iPhone (Safari)</div>
              <p className="text-xs">
                Tap the <strong>Share icon</strong> → <strong>Add to Home Screen</strong> → <strong>Add</strong>.
              </p>
            </div>
            <p className="text-xs text-stone-500">
              The <strong>SP Admin</strong> icon opens full-screen directly on your phone with bottom navigation and works over your restaurant Wi-Fi.
            </p>
          </div>
        </Modal>
      </div>
    </div>
  );
};
