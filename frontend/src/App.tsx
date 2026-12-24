import React, { useCallback, useEffect, useState } from "react";
import { QrCode, ChefHat, ShieldCheck, Wifi } from "lucide-react";
import type { User } from "./types";
import {
  clearAuthSession,
  getAuthToken,
  getStoredUser,
  setAuthSession,
  apiRequest,
} from "./services/api";
import {
  applySafeUpdate,
  startAutoUpdateWatcher,
  type AppVersionInfo,
} from "./services/autoUpdate";
import { BrandLogo } from "./components/BrandLogo";
import { LanguageToggle } from "./components/LanguageToggle";
import { ToastContainer, type ToastItem } from "./components/Toast";
import { useI18n } from "./i18n";
import { CustomerApp } from "./customer/CustomerApp";
import { KitchenDashboard } from "./kitchen/KitchenDashboard";
import { AdminLogin } from "./admin/AdminLogin";
import { AdminLayout } from "./admin/AdminLayout";
import { OwnerApp } from "./owner/OwnerApp";

function LandingPage() {
  const { t } = useI18n();
  return (
    <div className="min-h-screen bg-cream-100 flex flex-col items-center justify-center p-4 sm:p-6">
      <div className="fixed top-4 right-4 z-20">
        <LanguageToggle />
      </div>

      <div className="max-w-3xl w-full bg-white rounded-3xl border border-cream-200 shadow-soft overflow-hidden">
        <div className="bg-brand-800 px-8 py-9 text-white text-center border-b-4 border-accent-600">
          <div className="flex justify-center mb-4">
            <BrandLogo dark />
          </div>
          <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight">
            {t("common.appName")}
          </h1>
          <p className="mt-1 text-lg font-bold text-amber-200">
            {t("common.marathiName")}
          </p>
          <p className="mt-3 text-xs sm:text-sm text-emerald-100/90 max-w-md mx-auto">
            {t("landing.journey")}
          </p>
        </div>

        <div className="p-7 space-y-5">
          {/* Quick Links for Tables 1-5 */}
          <div>
            <div className="text-xs font-bold uppercase tracking-wider text-stone-500 mb-2.5 text-center">
              {t("landing.selectTablePreview")}
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              {[1, 2, 3, 4].map((num) => (
                <a
                  key={num}
                  href={`/menu?table=${num}`}
                  className="py-3 rounded-xl bg-cream-50 hover:bg-accent-600 hover:text-white border border-cream-300 text-center font-extrabold text-sm text-brand-800 transition"
                >
                  {t("common.table")} {num}
                </a>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2">
            <a
              href="/owner"
              className="group p-6 rounded-2xl border-2 border-brand-700 bg-brand-50 hover:bg-brand-700 hover:text-white transition text-center"
            >
              <div className="w-12 h-12 rounded-2xl bg-brand-700 text-white flex items-center justify-center mx-auto mb-3 group-hover:bg-white group-hover:text-brand-700 transition">
                <ShieldCheck className="w-6 h-6" />
              </div>
              <div className="font-extrabold text-lg">{t("landing.ownerCardTitle")}</div>
              <div className="text-xs opacity-75 mt-1">
                {t("landing.ownerCardDesc")}
              </div>
            </a>

            <a
              href="/menu?table=1"
              className="group p-6 rounded-2xl border-2 border-cream-200 hover:border-accent-500 bg-cream-50 hover:bg-white transition text-center"
            >
              <div className="w-12 h-12 rounded-2xl bg-accent-100 text-accent-700 flex items-center justify-center mx-auto mb-3">
                <QrCode className="w-6 h-6" />
              </div>
              <div className="font-extrabold text-lg text-stone-900">{t("landing.customerCardTitle")}</div>
              <div className="text-xs text-stone-500 mt-1">
                {t("landing.customerCardDesc")}
              </div>
            </a>
          </div>

          <div className="flex justify-center gap-5 text-xs font-semibold text-stone-500">
            <a href="/kitchen" className="hover:text-brand-700 inline-flex items-center gap-1">
              <ChefHat className="w-3.5 h-3.5" /> {t("landing.separateKitchen")}
            </a>
            <a href="/admin" className="hover:text-brand-700 inline-flex items-center gap-1">
              <ShieldCheck className="w-3.5 h-3.5" /> {t("landing.fullAdminConsole")}
            </a>
          </div>

          <div className="text-center text-xs text-stone-400 pt-2 border-t border-cream-200 flex items-center justify-center gap-1.5">
            <Wifi className="w-3.5 h-3.5" />
            <span>{t("common.offlineNotice")} • {t("common.poweredBy")}</span>
          </div>
        </div>
      </div>
    </div>
  );
}

export function App() {
  const path = window.location.pathname.toLowerCase();
  const [user, setUser] = useState<User | null>(() =>
    getAuthToken() ? getStoredUser<User>() : null
  );
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const [updateInfo, setUpdateInfo] = useState<AppVersionInfo | null>(null);

  const pushToast = useCallback(
    (type: "success" | "error" | "info", message: string) => {
      const id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      setToasts((prev) => [...prev.slice(-3), { id, type, message }]);
      window.setTimeout(() => {
        setToasts((prev) => prev.filter((t) => t.id !== id));
      }, 4200);
    },
    []
  );

  const handleLogout = useCallback(() => {
    // Revoke current trusted-device session cleanly on backend (best-effort offline)
    void apiRequest("/api/auth/logout", { method: "POST" }).catch(() => {});
    clearAuthSession();
    setUser(null);
    pushToast("info", "Signed out.");
  }, [pushToast]);

  // Watch for newly deployed versions (safe reload without losing session/settings)
  useEffect(() => {
    return startAutoUpdateWatcher((info) => {
      setUpdateInfo(info);
    });
  }, []);

  // Silently keep trusted-device session renewed on startup when remembered
  useEffect(() => {
    if (!getAuthToken()) return;
    void apiRequest<{ access_token: string; user: User }>("/api/auth/refresh", {
      method: "POST",
    })
      .then((res) => {
        if (res?.access_token && res?.user) {
          setAuthSession(res.access_token, res.user);
          setUser(res.user);
        }
      })
      .catch(() => {
        // Offline or network hiccup: keep existing valid local session intact
      });
  }, []);

  useEffect(() => {
    const onExpired = () => {
      setUser(null);
      pushToast("info", "Please sign in again.");
    };
    window.addEventListener("scanserve:session-expired", onExpired);
    return () => window.removeEventListener("scanserve:session-expired", onExpired);
  }, [pushToast]);

  useEffect(() => {
    // Keep session cleared if token disappeared
    if (!getAuthToken() && user) {
      setUser(null);
    }
    // Use dedicated PWA manifest per role for clean phone home-screen shortcuts
    const manifestLink = document.querySelector('link[rel="manifest"]');
    if (manifestLink && path.startsWith("/kitchen")) {
      manifestLink.setAttribute("href", "/kitchen-manifest.json");
      document.title = "Shree Prasad Kitchen — Order Display";
    } else if (manifestLink && (path.startsWith("/admin") || path.startsWith("/owner"))) {
      manifestLink.setAttribute("href", "/admin-manifest.json");
      document.title = "Shree Prasad Khanaval — Owner App";
    }
  }, [user, path]);

  let content: React.ReactNode;
  if (path.startsWith("/menu")) {
    content = <CustomerApp onToast={pushToast} />;
  } else if (path.startsWith("/owner")) {
    if (!user || !["admin", "staff", "super_admin"].includes(user.role)) {
      content = <AdminLogin mode="admin" onSuccess={setUser} />;
    } else {
      content = <OwnerApp user={user} onLogout={handleLogout} onToast={pushToast} />;
    }
  } else if (path.startsWith("/kitchen")) {
    if (!user || !["kitchen", "admin", "staff", "super_admin"].includes(user.role)) {
      content = <AdminLogin mode="kitchen" onSuccess={setUser} />;
    } else {
      content = (
        <KitchenDashboard user={user} onLogout={handleLogout} onToast={pushToast} />
      );
    }
  } else if (path.startsWith("/admin")) {
    if (!user || !["admin", "staff", "super_admin"].includes(user.role)) {
      content = <AdminLogin mode="admin" onSuccess={setUser} />;
    } else {
      content = (
        <AdminLayout user={user} onLogout={handleLogout} onToast={pushToast} />
      );
    }
  } else {
    content = <LandingPage />;
  }

  return (
    <>
      {updateInfo && (
        <div className="fixed bottom-4 left-1/2 -translate-x-1/2 z-[60] bg-brand-900 text-white px-4 py-2.5 rounded-2xl shadow-xl border border-amber-400/50 flex items-center gap-3 text-xs font-bold max-w-[92vw]">
          <span>New update available (v{updateInfo.version})</span>
          <button
            type="button"
            onClick={() => void applySafeUpdate(updateInfo.buildId)}
            className="px-3 py-1 rounded-xl bg-accent-600 hover:bg-accent-700 text-white font-extrabold shrink-0"
          >
            Update Now
          </button>
        </div>
      )}
      {content}
      <ToastContainer
        toasts={toasts}
        onDismiss={(id) => setToasts((prev) => prev.filter((t) => t.id !== id))}
      />
    </>
  );
}

export default App;
