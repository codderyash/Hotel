import React, { useState } from "react";
import { Lock, Mail, ArrowRight } from "lucide-react";
import type { User } from "../types";
import { apiRequest, setAuthSession } from "../services/api";
import { BrandLogo } from "../components/BrandLogo";
import { LanguageToggle } from "../components/LanguageToggle";
import { useI18n } from "../i18n";

interface AdminLoginProps {
  mode: "admin" | "kitchen";
  onSuccess: (user: User) => void;
}

export const AdminLogin: React.FC<AdminLoginProps> = ({ mode, onSuccess }) => {
  const { t } = useI18n();
  const [email, setEmail] = useState(
    mode === "kitchen" ? "kitchen@scanserve.local" : "admin@scanserve.local"
  );
  const [password, setPassword] = useState("");
  const [rememberMe, setRememberMe] = useState(true);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError(null);
    try {
      const res = await apiRequest<{ access_token: string; user: User }>(
        "/api/auth/login",
        {
          method: "POST",
          body: JSON.stringify({ email, password, remember_me: rememberMe }),
        }
      );
      setAuthSession(res.access_token, res.user);
      onSuccess(res.user);
    } catch (err) {
      setError(err instanceof Error ? err.message : t("common.errorGeneric"));
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-cream-100 flex flex-col items-center justify-center p-4">
      <div className="fixed top-4 right-4 z-20">
        <LanguageToggle />
      </div>

      <div className="w-full max-w-md bg-white rounded-3xl border border-cream-200 shadow-soft overflow-hidden">
        <div className="bg-brand-800 px-8 py-7 text-white border-b-4 border-accent-600">
          <BrandLogo dark />
          <h1 className="mt-5 text-xl font-extrabold">
            {mode === "kitchen" ? t("auth.kitchenSignIn") : t("auth.adminSignIn")}
          </h1>
          <p className="text-sm text-emerald-100/80 mt-1">
            {t("auth.offlineLoginHint")}
          </p>
        </div>

        <form onSubmit={handleSubmit} className="p-7 space-y-4">
          {error && (
            <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-red-700 text-xs font-semibold">
              {error}
            </div>
          )}

          <div>
            <label className="block text-xs font-bold text-stone-600 uppercase tracking-wide mb-1.5">
              {t("common.email")}
            </label>
            <div className="relative">
              <Mail className="w-4 h-4 text-stone-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="w-full pl-10 pr-4 py-2.5 rounded-xl border border-cream-300 bg-cream-50 text-sm focus:outline-none focus:ring-2 focus:ring-brand-700/20 focus:border-brand-700"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-bold text-stone-600 uppercase tracking-wide mb-1.5">
              {t("common.password")}
            </label>
            <div className="relative">
              <Lock className="w-4 h-4 text-stone-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder={t("common.password")}
                className="w-full pl-10 pr-4 py-2.5 rounded-xl border border-cream-300 bg-cream-50 text-sm focus:outline-none focus:ring-2 focus:ring-brand-700/20 focus:border-brand-700"
              />
            </div>
          </div>

          <label className="flex items-center gap-2 text-xs font-semibold text-stone-700 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={rememberMe}
              onChange={(e) => setRememberMe(e.target.checked)}
              className="w-4 h-4 accent-brand-700 rounded"
            />
            Remember this device (keep me logged in)
          </label>

          <button
            type="submit"
            disabled={loading}
            className="w-full py-3 rounded-xl bg-brand-700 hover:bg-brand-800 text-white font-bold text-sm flex items-center justify-center gap-2 transition"
          >
            {loading ? t("auth.signingIn") : t("auth.signInButton")}
            <ArrowRight className="w-4 h-4" />
          </button>

          <div className="pt-3 border-t border-cream-200 text-[11px] text-stone-500 space-y-1">
            <div className="font-bold text-stone-600">{t("auth.defaultAccounts")}</div>
            <div>Admin: <code>admin@scanserve.local</code> / <code>Admin@123</code></div>
            <div>Kitchen: <code>kitchen@scanserve.local</code> / <code>Kitchen@123</code></div>
          </div>

          <div className="flex justify-center gap-4 pt-1 text-xs font-semibold text-brand-700">
            <a href="/menu?table=1" className="hover:underline">{t("auth.customerMenuLink")}</a>
            <a href={mode === "kitchen" ? "/admin" : "/kitchen"} className="hover:underline">
              {mode === "kitchen" ? t("auth.adminDashboardLink") : t("auth.kitchenDisplayLink")}
            </a>
          </div>
          <div className="text-center text-[11px] text-stone-400 pt-1">
            {t("common.poweredBy")}
          </div>
        </form>
      </div>
    </div>
  );
};
