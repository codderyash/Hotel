import React from "react";
import type { OrderStatus } from "../types";
import { useI18n } from "../i18n";

const STATUS_CLASS: Record<OrderStatus, string> = {
  placed: "bg-amber-100 text-amber-800 border-amber-200",
  accepted: "bg-sky-100 text-sky-800 border-sky-200",
  preparing: "bg-orange-100 text-orange-800 border-orange-200",
  ready: "bg-emerald-100 text-emerald-800 border-emerald-200",
  served: "bg-indigo-100 text-indigo-800 border-indigo-200",
  completed: "bg-stone-100 text-stone-700 border-stone-200",
  cancelled: "bg-red-100 text-red-700 border-red-200",
};

export const StatusBadge: React.FC<{ status: OrderStatus; dark?: boolean }> = ({ status }) => {
  const { statusLabel } = useI18n();
  const cls = STATUS_CLASS[status] || STATUS_CLASS.placed;
  return (
    <span
      className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold border whitespace-nowrap ${cls}`}
    >
      {statusLabel(status)}
    </span>
  );
};
