import React, { useEffect, useMemo, useState } from "react";
import {
  Clock,
  AlertTriangle,
  Check,
  Flame,
  CheckCheck,
  Utensils,
  XCircle,
  ChevronDown,
  ChevronUp,
} from "lucide-react";
import type { Order, OrderStatus } from "../types";
import { useI18n } from "../i18n";
import { VegBadge } from "./VegBadge";
import { formatMoney, formatTime } from "../services/api";

interface OrderBoardProps {
  orders: Order[];
  dark?: boolean;
  currencySymbol?: string;
  delayedMinutes?: number;
  busyOrderIds: Set<number>;
  onAction: (order: Order, nextStatus: OrderStatus) => void;
  onReject: (order: Order) => void;
}

function calcElapsedMinutes(iso: string, nowMs: number): number {
  const parsed = new Date(iso.endsWith("Z") ? iso : `${iso}Z`).getTime();
  if (Number.isNaN(parsed)) return 0;
  return Math.max(0, Math.floor((nowMs - parsed) / 60000));
}

export const OrderBoard: React.FC<OrderBoardProps> = ({
  orders,
  dark = false,
  currencySymbol = "₹",
  delayedMinutes = 15,
  busyOrderIds,
  onAction,
  onReject,
}) => {
  const { t, itemName, itemDesc, statusLabel } = useI18n();
  const [tableFilter, setTableFilter] = useState<number | "all">("all");
  const [showCompleted, setShowCompleted] = useState(false);
  const [nowMs, setNowMs] = useState(() => Date.now());

  // Live elapsed-time ticker every 30s
  useEffect(() => {
    const id = window.setInterval(() => setNowMs(Date.now()), 30000);
    return () => window.clearInterval(id);
  }, []);

  const filtered = useMemo(() => {
    if (tableFilter === "all") return orders;
    return orders.filter((o) => o.table_number === tableFilter);
  }, [orders, tableFilter]);

  const newOrders = useMemo(
    () => filtered.filter((o) => o.status === "placed"),
    [filtered]
  );
  const preparingOrders = useMemo(
    () => filtered.filter((o) => o.status === "accepted" || o.status === "preparing"),
    [filtered]
  );
  const readyOrders = useMemo(
    () => filtered.filter((o) => o.status === "ready"),
    [filtered]
  );
  const servedOrders = useMemo(
    () => filtered.filter((o) => o.status === "served"),
    [filtered]
  );
  const completedOrders = useMemo(
    () => filtered.filter((o) => o.status === "completed"),
    [filtered]
  );

  const pendingCount = newOrders.length + preparingOrders.length + readyOrders.length;

  const renderCard = (order: Order) => {
    const isBusy = busyOrderIds.has(order.id);
    const activeTimer = ["placed", "accepted", "preparing"].includes(order.status);
    const elapsed = activeTimer
      ? calcElapsedMinutes(order.placed_at, nowMs)
      : order.elapsed_minutes;
    const isDelayed = activeTimer && (order.is_delayed || elapsed >= delayedMinutes);

    const isNew = order.status === "placed";
    const isPrep = order.status === "accepted" || order.status === "preparing";
    const isReady = order.status === "ready";
    const isServed = order.status === "served";

    const cardBg = dark ? "bg-stone-900 text-white" : "bg-white text-stone-900";
    const borderClass = isDelayed
      ? "border-red-500 ring-2 ring-red-500/30"
      : isNew
        ? dark
          ? "border-amber-400 ring-2 ring-amber-400/20"
          : "border-amber-500 ring-2 ring-amber-500/20"
        : isPrep
          ? "border-accent-500"
          : isReady
            ? "border-emerald-600"
            : dark
              ? "border-stone-700"
              : "border-cream-300";

    const hdrBg = isDelayed
      ? dark
        ? "bg-red-900/60"
        : "bg-red-50"
      : isNew
        ? dark
          ? "bg-amber-500/20"
          : "bg-amber-50"
        : isReady
          ? dark
            ? "bg-emerald-900/40"
            : "bg-emerald-50"
          : dark
            ? "bg-stone-800"
            : "bg-cream-50";

    const statusBadge = isNew
      ? { label: statusLabel("placed"), cls: "bg-amber-500 text-stone-950" }
      : isPrep
        ? { label: statusLabel("preparing"), cls: "bg-accent-600 text-white" }
        : isReady
          ? { label: statusLabel("ready"), cls: "bg-emerald-700 text-white" }
          : isServed
            ? { label: statusLabel("served"), cls: "bg-indigo-600 text-white" }
            : { label: statusLabel("completed"), cls: "bg-stone-600 text-white" };

    return (
      <article
        key={order.id}
        className={`rounded-2xl border-2 ${cardBg} ${borderClass} shadow-card overflow-hidden flex flex-col`}
      >
        {/* Top Row: Table, Order ID, Status & Elapsed Timer */}
        <div className={`px-3.5 py-2.5 border-b ${dark ? "border-stone-800" : "border-cream-200"} ${hdrBg} flex items-start justify-between gap-2`}>
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <span className={`text-xl font-black tracking-tight ${dark ? "text-white" : "text-brand-900"}`}>
                {order.table_number ? `${t("common.table")} ${order.table_number}` : t("common.walkIn")}
              </span>
              <span className={`px-2 py-0.5 rounded-full text-[10px] font-extrabold uppercase ${statusBadge.cls}`}>
                {statusBadge.label}
              </span>
            </div>
            <div className={`text-[11px] flex items-center gap-2 mt-0.5 flex-wrap ${dark ? "text-stone-300" : "text-stone-500"}`}>
              <span className={`font-mono px-1.5 py-0.5 rounded ${dark ? "bg-stone-950/70 text-amber-200" : "bg-white border border-cream-200 text-stone-700"}`}>
                {order.order_code}
              </span>
              <span className="inline-flex items-center gap-1">
                <Clock className="w-3 h-3" />
                {formatTime(order.placed_at)}
              </span>
            </div>
          </div>

          <div className="flex flex-col items-end shrink-0 gap-1">
            {activeTimer && (
              <span
                className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-lg text-xs font-extrabold ${
                  isDelayed
                    ? "bg-red-600 text-white"
                    : dark
                      ? "bg-stone-950/60 text-stone-200"
                      : "bg-white border border-cream-200 text-stone-700"
                }`}
                title={`${t("board.waiting")} ${elapsed}m`}
              >
                {isDelayed && <AlertTriangle className="w-3 h-3" />}
                {elapsed}m
              </span>
            )}
            <span className={`text-xs font-extrabold ${dark ? "text-amber-200" : "text-brand-800"}`}>
              {formatMoney(order.total_amount, currencySymbol)}
            </span>
          </div>
        </div>

        {/* Ordered Items & Special Instructions */}
        <div className="p-3.5 flex-1 space-y-2">
          {order.items.map((item) => (
            <div
              key={item.id}
              className={`flex items-start gap-2.5 pb-2 border-b last:border-b-0 last:pb-0 ${
                dark ? "border-stone-800" : "border-cream-200"
              }`}
            >
              <span className="min-w-[30px] h-7 rounded-lg bg-accent-600 text-white font-black text-sm flex items-center justify-center shrink-0">
                {item.quantity}
              </span>
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-1.5">
                  <VegBadge isVeg={item.is_veg_snapshot} />
                  <span className={`font-bold text-sm sm:text-[15px] leading-snug ${dark ? "text-white" : "text-stone-900"}`}>
                    {itemName(item.item_name_snapshot)}
                  </span>
                </div>
                {itemDesc({ name: item.item_name_snapshot, description: null }) && (
                  <div className={`text-[11px] mt-0.5 leading-snug ${dark ? "text-stone-400" : "text-stone-500"}`}>
                    {itemDesc({ name: item.item_name_snapshot, description: null })}
                  </div>
                )}
                {item.special_instructions && (
                  <div
                    className={`mt-1 text-xs font-semibold rounded-lg px-2 py-1 border ${
                      dark
                        ? "text-amber-200 bg-amber-500/15 border-amber-500/35"
                        : "text-amber-900 bg-amber-50 border-amber-200"
                    }`}
                  >
                    {t("common.note")}: {item.special_instructions}
                  </div>
                )}
              </div>
            </div>
          ))}
          {order.notes && (
            <div
              className={`text-xs font-semibold rounded-lg px-2.5 py-1.5 border ${
                dark
                  ? "text-amber-200 bg-amber-500/15 border-amber-500/35"
                  : "text-amber-900 bg-amber-50 border-amber-200"
              }`}
            >
              {t("common.note")}: {order.notes}
            </div>
          )}
        </div>

        {/* Single Clear Action Button -> Automatically Moves Order to Next Column */}
        {order.status !== "completed" && order.status !== "cancelled" && (
          <div className={`p-2.5 border-t flex gap-2 ${dark ? "bg-stone-950 border-stone-800" : "bg-cream-50 border-cream-200"}`}>
            {isNew && (
              <>
                <button
                  type="button"
                  disabled={isBusy}
                  onClick={() => onReject(order)}
                  className={`px-3 py-3 rounded-xl font-bold text-xs flex items-center justify-center gap-1 border disabled:opacity-50 ${
                    dark
                      ? "bg-red-600/20 hover:bg-red-600 text-red-200 hover:text-white border-red-500/40"
                      : "bg-red-50 hover:bg-red-100 text-red-700 border-red-200"
                  }`}
                >
                  <XCircle className="w-4 h-4" />
                  {t("board.reject")}
                </button>
                <button
                  type="button"
                  disabled={isBusy}
                  onClick={() => onAction(order, "preparing")}
                  className="flex-1 py-3 rounded-xl bg-brand-700 hover:bg-brand-800 disabled:opacity-50 text-white font-extrabold text-sm flex items-center justify-center gap-1.5 active:scale-[0.98] transition"
                >
                  <Flame className="w-4 h-4" />
                  {isBusy ? "..." : t("board.acceptOrder")}
                </button>
              </>
            )}

            {isPrep && (
              <button
                type="button"
                disabled={isBusy}
                onClick={() => onAction(order, "ready")}
                className="w-full py-3 rounded-xl bg-accent-600 hover:bg-accent-700 disabled:opacity-50 text-white font-extrabold text-sm flex items-center justify-center gap-1.5 active:scale-[0.98] transition"
              >
                <CheckCheck className="w-4 h-4" />
                {isBusy ? "..." : t("board.markReady")}
              </button>
            )}

            {isReady && (
              <button
                type="button"
                disabled={isBusy}
                onClick={() => onAction(order, "served")}
                className="w-full py-3 rounded-xl bg-emerald-700 hover:bg-emerald-800 disabled:opacity-50 text-white font-extrabold text-sm flex items-center justify-center gap-1.5 active:scale-[0.98] transition"
              >
                <Utensils className="w-4 h-4" />
                {isBusy ? "..." : t("board.markServed")}
              </button>
            )}

            {isServed && (
              <button
                type="button"
                disabled={isBusy}
                onClick={() => onAction(order, "completed")}
                className={`w-full py-3 rounded-xl disabled:opacity-50 font-extrabold text-sm flex items-center justify-center gap-1.5 active:scale-[0.98] transition ${
                  dark
                    ? "bg-stone-700 hover:bg-stone-600 text-white"
                    : "bg-stone-800 hover:bg-stone-900 text-white"
                }`}
              >
                <Check className="w-4 h-4" />
                {isBusy ? "..." : t("board.markCompleted")}
              </button>
            )}
          </div>
        )}
      </article>
    );
  };

  const sections = [
    { key: "new", title: t("board.newOrders"), dot: "bg-amber-500", list: newOrders },
    { key: "preparing", title: t("board.preparing"), dot: "bg-accent-600", list: preparingOrders },
    { key: "ready", title: t("board.ready"), dot: "bg-emerald-600", list: readyOrders },
    { key: "served", title: t("board.served"), dot: "bg-indigo-600", list: servedOrders },
  ];

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 flex-wrap">
          <button
            type="button"
            onClick={() => setTableFilter("all")}
            className={`px-3 py-1.5 rounded-xl text-xs font-extrabold border transition ${
              tableFilter === "all"
                ? "bg-brand-700 text-white border-brand-700"
                : dark
                  ? "bg-stone-800 text-stone-200 border-stone-700"
                  : "bg-white text-stone-700 border-cream-300"
            }`}
          >
            {t("common.allTables")}
          </button>
          {[1, 2, 3, 4].map((num) => (
            <button
              key={num}
              type="button"
              onClick={() => setTableFilter(num)}
              className={`px-3 py-1.5 rounded-xl text-xs font-extrabold border transition ${
                tableFilter === num
                  ? "bg-accent-600 text-white border-accent-600"
                  : dark
                    ? "bg-stone-800 text-stone-200 border-stone-700"
                    : "bg-white text-stone-700 border-cream-300"
              }`}
            >
              {t("common.table")} {num}
            </button>
          ))}
        </div>

        <span
          className={`px-3 py-1 rounded-full text-xs font-extrabold ${
            pendingCount > 0
              ? "bg-accent-600 text-white"
              : dark
                ? "bg-stone-800 text-stone-300"
                : "bg-cream-200 text-stone-700"
          }`}
        >
          {t("common.pending")}: {pendingCount}
        </span>
      </div>

      {/* Single-Page Responsive Kanban Board:
          - Smartphone (< lg): Vertical priority stack (New -> Preparing -> Ready -> Served)
          - Laptop/Desktop (>= lg): 4 columns side by side */}
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4 items-start">
        {sections.map((sec) => (
          <section
            key={sec.key}
            className={`rounded-2xl p-3 border ${
              dark
                ? "bg-stone-950/60 border-stone-800"
                : "bg-cream-200/45 border-cream-300"
            }`}
          >
            <div className="flex items-center justify-between mb-3 px-1">
              <div className="flex items-center gap-2">
                <span className={`w-3 h-3 rounded-full ${sec.dot}`} />
                <h2 className={`font-extrabold text-sm sm:text-base ${dark ? "text-white" : "text-stone-900"}`}>
                  {sec.title}
                </h2>
              </div>
              <span
                className={`px-2.5 py-0.5 rounded-full text-xs font-black ${
                  sec.key === "new" && sec.list.length > 0
                    ? "bg-amber-500 text-stone-950"
                    : dark
                      ? "bg-stone-800 text-stone-200"
                      : "bg-white text-stone-800 border border-cream-300"
                }`}
              >
                {sec.list.length}
              </span>
            </div>

            <div className="space-y-3">
              {sec.list.length === 0 ? (
                <div
                  className={`rounded-xl border border-dashed py-7 text-center text-xs font-medium ${
                    dark
                      ? "border-stone-800 text-stone-500"
                      : "border-cream-300 text-stone-400"
                  }`}
                >
                  {t("board.noOrders")}
                </div>
              ) : (
                sec.list.map(renderCard)
              )}
            </div>
          </section>
        ))}
      </div>

      {/* Collapsible Completed Orders Section (keeps board uncluttered) */}
      {completedOrders.length > 0 && (
        <div
          className={`rounded-2xl border overflow-hidden ${
            dark ? "bg-stone-900 border-stone-800" : "bg-white border-cream-200"
          }`}
        >
          <button
            type="button"
            onClick={() => setShowCompleted((v) => !v)}
            className={`w-full px-4 py-3 flex items-center justify-between text-sm font-extrabold ${
              dark ? "text-stone-200 hover:bg-stone-800" : "text-stone-700 hover:bg-cream-50"
            }`}
          >
            <span>
              {showCompleted ? t("board.hideCompleted") : t("board.showCompleted")} ({completedOrders.length})
            </span>
            {showCompleted ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
          </button>

          {showCompleted && (
            <div className="p-3 pt-0 grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-3">
              {completedOrders.map(renderCard)}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
