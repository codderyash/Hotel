import React from "react";
import { X, Plus, Minus, Trash2, ShoppingBag } from "lucide-react";
import type { CartItem, Restaurant } from "../types";
import { useI18n } from "../i18n";
import { VegBadge } from "../components/VegBadge";
import { formatMoney } from "../services/api";

interface CartDrawerProps {
  open: boolean;
  onClose: () => void;
  cart: CartItem[];
  restaurant: Restaurant;
  tableNumber: number;
  orderNotes: string;
  submitting: boolean;
  onChangeNotes: (v: string) => void;
  onUpdateQty: (menuItemId: number, delta: number) => void;
  onRemoveItem: (menuItemId: number) => void;
  onPlaceOrder: () => void;
}

export const CartDrawer: React.FC<CartDrawerProps> = ({
  open,
  onClose,
  cart,
  restaurant,
  tableNumber,
  orderNotes,
  submitting,
  onChangeNotes,
  onUpdateQty,
  onRemoveItem,
  onPlaceOrder,
}) => {
  const { t, itemName, itemDesc } = useI18n();
  if (!open) return null;

  const sym = restaurant.currency_symbol || "₹";
  const taxRate = Number(restaurant.tax_rate || 0);

  const grossSubtotal = cart.reduce(
    (sum, c) => sum + Number(c.menuItem.price) * c.quantity,
    0
  );
  const netSubtotal = cart.reduce(
    (sum, c) => sum + Number(c.menuItem.effective_price) * c.quantity,
    0
  );
  const discount = Math.max(0, grossSubtotal - netSubtotal);
  const taxAmount = (netSubtotal * taxRate) / 100;
  const grandTotal = netSubtotal + taxAmount;

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-stone-900/50">
      <div className="w-full sm:max-w-lg bg-cream-50 rounded-t-3xl sm:rounded-3xl max-h-[90vh] flex flex-col overflow-hidden shadow-2xl border border-cream-200">
        <div className="flex items-center justify-between px-5 py-4 bg-white border-b border-cream-200">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-brand-700 text-white flex items-center justify-center">
              <ShoppingBag className="w-5 h-5" />
            </div>
            <div>
              <h2 className="font-extrabold text-stone-900 text-lg">{t("customer.yourOrder")}</h2>
              <p className="text-xs font-semibold text-stone-500">
                {t("common.table")} {tableNumber} • {cart.reduce((s, c) => s + c.quantity, 0)} {t("customer.itemsSelected")}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-xl hover:bg-cream-200 text-stone-700"
            aria-label={t("common.close")}
          >
            <X className="w-6 h-6" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-4 space-y-3">
          {cart.length === 0 ? (
            <div className="text-center py-12 text-stone-500">
              <ShoppingBag className="w-10 h-10 mx-auto mb-2 opacity-30" />
              <p className="font-bold text-base">{t("customer.cartEmpty")}</p>
              <p className="text-sm mt-1">{t("customer.cartEmptyHint")}</p>
            </div>
          ) : (
            <>
              {cart.map((entry) => (
                <div
                  key={entry.menuItem.id}
                  className="bg-white rounded-2xl border border-cream-200 p-3.5 flex items-center justify-between gap-3"
                >
                  <div className="flex items-start gap-2.5 min-w-0">
                    <div className="mt-1 shrink-0">
                      <VegBadge isVeg={entry.menuItem.is_veg} />
                    </div>
                    <div className="min-w-0">
                      <div className="font-bold text-stone-900 text-base leading-snug">
                        {itemName(entry.menuItem)}
                      </div>
                      {itemDesc(entry.menuItem) && (
                        <div className="text-[11px] text-stone-500 mt-0.5 leading-snug">
                          {itemDesc(entry.menuItem)}
                        </div>
                      )}
                      <div className="text-sm font-semibold text-brand-800 mt-0.5">
                        {formatMoney(
                          Number(entry.menuItem.effective_price) * entry.quantity,
                          sym
                        )}
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <div className="inline-flex items-center rounded-xl border border-cream-300 bg-cream-50 overflow-hidden">
                      <button
                        type="button"
                        onClick={() => onUpdateQty(entry.menuItem.id, -1)}
                        className="p-2.5 text-stone-800 hover:bg-cream-200"
                      >
                        <Minus className="w-4 h-4" />
                      </button>
                      <span className="px-2.5 text-sm font-extrabold text-stone-900">
                        {entry.quantity}
                      </span>
                      <button
                        type="button"
                        onClick={() => onUpdateQty(entry.menuItem.id, 1)}
                        className="p-2.5 text-stone-800 hover:bg-cream-200"
                      >
                        <Plus className="w-4 h-4" />
                      </button>
                    </div>
                    <button
                      type="button"
                      onClick={() => onRemoveItem(entry.menuItem.id)}
                      className="p-2 rounded-xl text-stone-400 hover:text-red-600 hover:bg-red-50"
                      aria-label={t("common.delete")}
                    >
                      <Trash2 className="w-5 h-5" />
                    </button>
                  </div>
                </div>
              ))}

              <div className="bg-white rounded-2xl border border-cream-200 p-3">
                <input
                  type="text"
                  value={orderNotes}
                  onChange={(e) => onChangeNotes(e.target.value)}
                  placeholder={t("customer.cookingNote")}
                  className="w-full px-3 py-2.5 text-sm rounded-xl border border-cream-300 bg-cream-50 focus:outline-none focus:border-brand-700"
                  maxLength={300}
                />
              </div>

              <div className="bg-white rounded-2xl border border-cream-200 p-4 space-y-1.5 text-sm">
                <div className="flex justify-between text-stone-600">
                  <span>{t("common.subtotal")}</span>
                  <span>{formatMoney(grossSubtotal, sym)}</span>
                </div>
                {discount > 0 && (
                  <div className="flex justify-between text-emerald-700 font-semibold">
                    <span>{t("common.discount")}</span>
                    <span>- {formatMoney(discount, sym)}</span>
                  </div>
                )}
                {taxRate > 0 && (
                  <div className="flex justify-between text-stone-600">
                    <span>
                      {t("common.tax")} ({taxRate.toFixed(1)}%)
                    </span>
                    <span>{formatMoney(taxAmount, sym)}</span>
                  </div>
                )}
                <div className="border-t border-cream-200 pt-2.5 mt-2 flex justify-between font-extrabold text-lg text-brand-800">
                  <span>{t("common.totalAmount")}</span>
                  <span>{formatMoney(grandTotal, sym)}</span>
                </div>
              </div>
            </>
          )}
        </div>

        {cart.length > 0 && (
          <div className="p-4 bg-white border-t border-cream-200">
            <button
              type="button"
              disabled={submitting}
              onClick={onPlaceOrder}
              className="w-full py-4 rounded-2xl bg-accent-600 hover:bg-accent-700 disabled:bg-stone-300 text-white font-extrabold text-lg shadow-soft active:scale-[0.99] transition"
            >
              {submitting
                ? t("customer.placingOrder")
                : `${t("customer.placeOrder")}  •  ${formatMoney(grandTotal, sym)}`}
            </button>
          </div>
        )}
      </div>
    </div>
  );
};
