import React, { useCallback, useEffect, useState } from "react";
import { Building2, Plus } from "lucide-react";
import { apiRequest, formatMoney } from "../services/api";
import { Modal } from "../components/Modal";

interface SaaSRow {
  restaurant: { id: number; name: string; slug: string; is_active: boolean };
  subscription: { plan_name: string; status: string; monthly_price: string; max_tables: number } | null;
  usage: { tables: number; orders: number; gross_revenue: number };
}

export const SuperAdminPage: React.FC<{
  onToast: (t: "success" | "error" | "info", m: string) => void;
}> = ({ onToast }) => {
  const [rows, setRows] = useState<SaaSRow[]>([]);
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [slug, setSlug] = useState("");
  const [plan, setPlan] = useState("offline_pro");

  const load = useCallback(async () => {
    const data = await apiRequest<SaaSRow[]>("/api/restaurant/saas/all");
    setRows(data);
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiRequest("/api/restaurant/saas/register", {
        method: "POST",
        body: JSON.stringify({ name, slug, plan_name: plan }),
      });
      setOpen(false);
      setName("");
      setSlug("");
      onToast("success", "Restaurant registered in multi-tenant schema.");
      await load();
    } catch (err) {
      onToast("error", err instanceof Error ? err.message : "Registration failed.");
    }
  };

  const handleToggle = async (id: number) => {
    await apiRequest(`/api/restaurant/saas/${id}/toggle-active`, { method: "PATCH" });
    await load();
  };

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between gap-3">
        <div>
          <h2 className="font-bold text-stone-900">Super Admin — Multi-Restaurant SaaS Foundation</h2>
          <p className="text-xs text-stone-500">
            Local restaurant operations remain independent of online subscription checks.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setOpen(true)}
          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-brand-700 text-white text-xs font-bold"
        >
          <Plus className="w-4 h-4" />
          Register Restaurant
        </button>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {rows.map((row) => (
          <div key={row.restaurant.id} className="bg-white rounded-2xl border border-cream-200 p-5 shadow-card space-y-3">
            <div className="flex items-start justify-between">
              <div className="flex items-center gap-2.5">
                <div className="w-10 h-10 rounded-xl bg-brand-700 text-white flex items-center justify-center">
                  <Building2 className="w-5 h-5" />
                </div>
                <div>
                  <div className="font-bold text-stone-900">{row.restaurant.name}</div>
                  <div className="text-xs text-stone-400 font-mono">{row.restaurant.slug}</div>
                </div>
              </div>
              <button
                type="button"
                onClick={() => void handleToggle(row.restaurant.id)}
                className={`px-3 py-1 rounded-full text-xs font-bold ${
                  row.restaurant.is_active
                    ? "bg-emerald-100 text-emerald-800"
                    : "bg-red-100 text-red-700"
                }`}
              >
                {row.restaurant.is_active ? "Active" : "Suspended"}
              </button>
            </div>
            <div className="grid grid-cols-3 gap-2 text-center text-xs">
              <div className="p-2 rounded-xl bg-cream-50">
                <div className="text-stone-400">Tables</div>
                <div className="font-extrabold text-stone-900">{row.usage.tables}</div>
              </div>
              <div className="p-2 rounded-xl bg-cream-50">
                <div className="text-stone-400">Orders</div>
                <div className="font-extrabold text-stone-900">{row.usage.orders}</div>
              </div>
              <div className="p-2 rounded-xl bg-cream-50">
                <div className="text-stone-400">Revenue</div>
                <div className="font-extrabold text-brand-800">{formatMoney(row.usage.gross_revenue)}</div>
              </div>
            </div>
            {row.subscription && (
              <div className="text-xs text-stone-500 flex justify-between border-t border-cream-200 pt-2">
                <span>Plan: <strong className="uppercase">{row.subscription.plan_name}</strong></span>
                <span>Status: <strong className="capitalize">{row.subscription.status}</strong></span>
              </div>
            )}
          </div>
        ))}
      </div>

      <Modal open={open} onClose={() => setOpen(false)} title="Register New Restaurant">
        <form onSubmit={handleRegister} className="space-y-3 text-sm">
          <input required placeholder="Restaurant Name" value={name} onChange={(e) => setName(e.target.value)} className="w-full px-3 py-2 rounded-xl border border-cream-300" />
          <input required placeholder="slug-lowercase-only" pattern="^[a-z0-9-]+$" value={slug} onChange={(e) => setSlug(e.target.value)} className="w-full px-3 py-2 rounded-xl border border-cream-300" />
          <select value={plan} onChange={(e) => setPlan(e.target.value)} className="w-full px-3 py-2 rounded-xl border border-cream-300 bg-white">
            <option value="offline_starter">Offline Starter</option>
            <option value="offline_pro">Offline Pro</option>
            <option value="saas_enterprise">SaaS Enterprise</option>
          </select>
          <button type="submit" className="w-full py-2.5 rounded-xl bg-brand-700 text-white font-bold">Register</button>
        </form>
      </Modal>
    </div>
  );
};
