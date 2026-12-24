import React, { useCallback, useEffect, useState } from "react";
import { Bell, CheckCircle2 } from "lucide-react";
import type { WaiterRequest } from "../types";
import { apiRequest, formatDateTime } from "../services/api";
import { useI18n } from "../i18n";

interface WaiterRequestsPageProps {
  refreshSignal: number;
  onToast: (type: "success" | "error" | "info", msg: string) => void;
}

export const WaiterRequestsPage: React.FC<WaiterRequestsPageProps> = ({
  refreshSignal,
  onToast,
}) => {
  const { t } = useI18n();
  const [requests, setRequests] = useState<WaiterRequest[]>([]);

  const load = useCallback(async () => {
    const data = await apiRequest<WaiterRequest[]>("/api/requests");
    setRequests(data);
  }, []);

  useEffect(() => {
    void load();
  }, [load, refreshSignal]);

  const updateStatus = async (id: number, status: "acknowledged" | "resolved") => {
    await apiRequest(`/api/requests/${id}/status`, {
      method: "PATCH",
      body: JSON.stringify({ status }),
    });
    onToast("success", `Request marked ${status}.`);
    await load();
  };

  return (
    <div className="space-y-4">
      <div>
        <h2 className="font-bold text-stone-900">{t("admin.customerRequests")}</h2>
        <p className="text-xs text-stone-500">{t("customer.callWaiter")} • {t("customer.requestBill")}</p>
      </div>

      {requests.length === 0 ? (
        <div className="bg-white rounded-2xl border border-cream-200 p-10 text-center text-stone-400">
          {t("admin.noRequests")}
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {requests.map((r) => (
            <div
              key={r.id}
              className={`bg-white rounded-2xl border-2 p-4 shadow-card ${
                r.status === "pending"
                  ? "border-accent-500"
                  : r.status === "acknowledged"
                    ? "border-amber-300"
                    : "border-cream-200 opacity-75"
              }`}
            >
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-center gap-2">
                  <div className="w-9 h-9 rounded-xl bg-accent-50 text-accent-600 flex items-center justify-center">
                    <Bell className="w-4 h-4" />
                  </div>
                  <div>
                    <div className="font-extrabold text-stone-900">{r.table_display_name}</div>
                    <div className="text-xs text-accent-700 font-semibold capitalize">
                      {r.request_type.replace("_", " ")}
                    </div>
                  </div>
                </div>
                <span className="text-[11px] font-bold uppercase px-2 py-0.5 rounded-full bg-cream-100 text-stone-600">
                  {r.status}
                </span>
              </div>
              <div className="text-xs text-stone-400 mt-3">{formatDateTime(r.created_at)}</div>
              {r.status !== "resolved" && (
                <div className="flex gap-2 mt-3">
                  {r.status === "pending" && (
                    <button
                      type="button"
                      onClick={() => void updateStatus(r.id, "acknowledged")}
                      className="flex-1 py-2 rounded-xl bg-amber-100 text-amber-900 text-xs font-bold hover:bg-amber-200"
                    >
                      Acknowledge
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => void updateStatus(r.id, "resolved")}
                    className="flex-1 inline-flex items-center justify-center gap-1 py-2 rounded-xl bg-brand-700 text-white text-xs font-bold hover:bg-brand-800"
                  >
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    Resolve
                  </button>
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
