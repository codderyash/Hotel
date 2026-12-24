import React, { useEffect, useState } from "react";
import {
  IndianRupee,
  ShoppingBag,
  Users,
  Clock,
  CheckCircle2,
  TrendingUp,
  Bell,
} from "lucide-react";
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
} from "recharts";
import type { AnalyticsOverview } from "../types";
import { apiRequest, formatMoney } from "../services/api";
import { VegBadge } from "../components/VegBadge";
import { useI18n } from "../i18n";

interface OverviewPageProps {
  currencySymbol: string;
  refreshSignal: number;
}

export const OverviewPage: React.FC<OverviewPageProps> = ({
  currencySymbol,
  refreshSignal,
}) => {
  const { t, itemName } = useI18n();
  const [data, setData] = useState<AnalyticsOverview | null>(null);
  const [range, setRange] = useState<"daily" | "weekly" | "monthly">("daily");
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const load = async () => {
      try {
        const res = await apiRequest<AnalyticsOverview>("/api/analytics/overview");
        setData(res);
      } finally {
        setLoading(false);
      }
    };
    void load();
  }, [refreshSignal]);

  if (loading || !data) {
    return <div className="p-8 text-stone-500 text-sm">{t("common.loading")}</div>;
  }

  const { kpis, best_sellers, charts } = data;
  const chartRows = charts[range];

  const cards = [
    {
      label: t("admin.todayRevenue"),
      value: formatMoney(kpis.today_revenue, currencySymbol),
      sub: `${t("common.paid")}: ${formatMoney(kpis.total_paid_revenue, currencySymbol)}`,
      icon: IndianRupee,
      tone: "bg-brand-700 text-white",
    },
    {
      label: t("admin.totalOrdersToday"),
      value: String(kpis.today_orders),
      sub: `${t("status.completed")}: ${kpis.completed_orders_today}`,
      icon: ShoppingBag,
      tone: "bg-accent-600 text-white",
    },
    {
      label: t("admin.activeTables"),
      value: `${kpis.active_tables} / ${kpis.total_tables}`,
      sub: t("common.occupied"),
      icon: Users,
      tone: "bg-emerald-100 text-brand-800",
    },
    {
      label: t("admin.pendingOrders"),
      value: String(kpis.pending_orders),
      sub: t("common.pending"),
      icon: Clock,
      tone: "bg-amber-100 text-amber-800",
    },
    {
      label: t("admin.avgOrderValue"),
      value: formatMoney(kpis.avg_order_value, currencySymbol),
      sub: t("owner.ordersToday"),
      icon: TrendingUp,
      tone: "bg-orange-100 text-accent-700",
    },
    {
      label: t("admin.openAlerts"),
      value: String(kpis.pending_waiter_requests),
      sub: t("customer.callWaiter"),
      icon: Bell,
      tone: "bg-cream-200 text-stone-800",
    },
  ];

  return (
    <div className="space-y-6">
      {/* KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
        {cards.map((c) => {
          const Icon = c.icon;
          return (
            <div
              key={c.label}
              className="bg-white rounded-2xl border border-cream-200 p-5 shadow-card flex items-start justify-between gap-3"
            >
              <div>
                <div className="text-xs font-semibold text-stone-500 uppercase tracking-wide">
                  {c.label}
                </div>
                <div className="text-2xl font-extrabold text-stone-900 mt-1">
                  {c.value}
                </div>
                <div className="text-xs text-stone-400 mt-1">{c.sub}</div>
              </div>
              <div className={`w-11 h-11 rounded-2xl flex items-center justify-center shrink-0 ${c.tone}`}>
                <Icon className="w-5 h-5" />
              </div>
            </div>
          );
        })}
      </div>

      {/* Charts + Best Sellers */}
      <div className="grid grid-cols-1 xl:grid-cols-3 gap-6">
        <div className="xl:col-span-2 bg-white rounded-2xl border border-cream-200 p-5 shadow-card">
          <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
            <div>
              <h2 className="font-bold text-stone-900 text-base">{t("admin.salesOverview")}</h2>
              <p className="text-xs text-stone-500">{t("common.offlineNotice")}</p>
            </div>
            <div className="flex bg-cream-100 rounded-xl p-1 gap-1">
              {(["daily", "weekly", "monthly"] as const).map((r) => (
                <button
                  key={r}
                  type="button"
                  onClick={() => setRange(r)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-bold transition ${
                    range === r
                      ? "bg-brand-700 text-white shadow-sm"
                      : "text-stone-600 hover:text-stone-900"
                  }`}
                >
                  {t(`admin.${r}`)}
                </button>
              ))}
            </div>
          </div>

          <div className="h-72 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={chartRows}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E8DFCF" vertical={false} />
                <XAxis dataKey="label" tick={{ fontSize: 12, fill: "#57534E" }} />
                <YAxis tick={{ fontSize: 12, fill: "#57534E" }} />
                <Tooltip
                  formatter={(value: number) => [formatMoney(value, currencySymbol), "Revenue"]}
                  contentStyle={{
                    borderRadius: 12,
                    border: "1px solid #E8DFCF",
                    boxShadow: "0 8px 20px rgba(0,0,0,0.08)",
                  }}
                />
                <Bar dataKey="revenue" fill="#14532D" radius={[8, 8, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Best Sellers */}
        <div className="bg-white rounded-2xl border border-cream-200 p-5 shadow-card">
          <h2 className="font-bold text-stone-900 text-base mb-1">{t("admin.bestSellers")}</h2>
          <p className="text-xs text-stone-500 mb-4">{t("common.offlineNotice")}</p>
          {best_sellers.length === 0 ? (
            <div className="text-sm text-stone-400 py-8 text-center">{t("admin.noSalesYet")}</div>
          ) : (
            <div className="space-y-3">
              {best_sellers.map((item, idx) => (
                <div
                  key={item.name}
                  className="flex items-center justify-between gap-2 p-2.5 rounded-xl bg-cream-50 border border-cream-200"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span className="w-6 h-6 rounded-lg bg-brand-700 text-white text-xs font-extrabold flex items-center justify-center shrink-0">
                      {idx + 1}
                    </span>
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <VegBadge isVeg={item.is_veg} />
                        <span className="text-sm font-bold text-stone-800 truncate">
                          {itemName(item.name)}
                        </span>
                      </div>
                      <span className="text-[11px] text-stone-500">
                        {item.quantity} {t("admin.sold")}
                      </span>
                    </div>
                  </div>
                  <span className="text-sm font-extrabold text-brand-800 shrink-0">
                    {formatMoney(item.revenue, currencySymbol)}
                  </span>
                </div>
              ))}
            </div>
          )}
          <div className="mt-4 flex items-center gap-2 text-xs text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-xl px-3 py-2">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            All charts work 100% offline with local data.
          </div>
        </div>
      </div>
    </div>
  );
};
