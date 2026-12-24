import React from "react";
import { Plus, Minus, Utensils } from "lucide-react";
import type { MenuItem } from "../types";
import { useI18n } from "../i18n";
import { VegBadge } from "../components/VegBadge";
import { formatMoney } from "../services/api";

interface MenuItemCardProps {
  item: MenuItem;
  currencySymbol: string;
  quantity: number;
  onAdd: (item: MenuItem) => void;
  onDecrement: (item: MenuItem) => void;
}

export const MenuItemCard: React.FC<MenuItemCardProps> = ({
  item,
  currencySymbol,
  quantity,
  onAdd,
  onDecrement,
}) => {
  const { lang, t, itemName, itemDesc } = useI18n();
  const hasDiscount = Number(item.discount_percent) > 0;
  const isAps = Number(item.effective_price) <= 0 || Number(item.price) <= 0;
  const unavailable = !item.is_available;
  const desc = itemDesc(item);

  return (
    <article
      className={`bg-white rounded-2xl border border-cream-200 shadow-card p-3 flex items-center gap-3.5 ${
        unavailable ? "opacity-60" : ""
      }`}
    >
      {/* Food Image or Clean Neutral Local Placeholder */}
      <div className="relative w-20 h-20 sm:w-24 sm:h-24 shrink-0 rounded-xl overflow-hidden bg-cream-100 border border-cream-200 flex items-center justify-center">
        {item.image_url ? (
          <img
            src={item.image_url}
            alt={itemName(item)}
            loading="lazy"
            className="w-full h-full object-cover"
          />
        ) : (
          <Utensils className="w-7 h-7 text-brand-700/35" />
        )}
        {unavailable && (
          <div className="absolute inset-0 bg-stone-900/60 flex items-center justify-center">
            <span className="bg-white text-stone-900 text-xs font-bold px-2 py-0.5 rounded-md">
              {t("common.soldOut")}
            </span>
          </div>
        )}
      </div>

      {/* Name, Thali Components, Price / APS & Touch +/- Buttons */}
      <div className="flex-1 min-w-0 flex flex-col justify-between self-stretch py-0.5">
        <div>
          <div className="flex items-start gap-2">
            <div className="mt-1 shrink-0">
              <VegBadge isVeg={item.is_veg} />
            </div>
            <h3 className="font-bold text-stone-900 text-base sm:text-lg leading-snug">
              {itemName(item)}
            </h3>
          </div>
          {desc && (
            <p className="text-xs text-stone-600 mt-1 leading-relaxed font-medium">
              {desc}
            </p>
          )}
        </div>

        <div className="flex items-center justify-between gap-2 mt-2.5 flex-wrap">
          <div className="flex items-baseline gap-1.5">
            {isAps ? (
              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-amber-50 border border-amber-300 text-amber-900 font-extrabold text-xs sm:text-sm">
                APS • {lang === "mr" ? "किंमत विचारा" : "Ask for Price"}
              </span>
            ) : (
              <>
                <span className="font-extrabold text-brand-800 text-lg">
                  {formatMoney(item.effective_price, currencySymbol)}
                </span>
                {hasDiscount && (
                  <span className="text-xs text-stone-400 line-through">
                    {formatMoney(item.price, currencySymbol)}
                  </span>
                )}
              </>
            )}
          </div>

          {unavailable ? (
            <span className="text-xs font-bold text-stone-500 px-3 py-2 rounded-xl border border-stone-200 bg-stone-50">
              {t("common.unavailable")}
            </span>
          ) : isAps ? (
            <span className="text-[11px] font-bold text-amber-800 px-3 py-2 rounded-xl border border-amber-200 bg-amber-50">
              {lang === "mr" ? "काउंटरवर विचारा" : "Confirm at counter"}
            </span>
          ) : quantity === 0 ? (
            <button
              type="button"
              onClick={() => onAdd(item)}
              className="inline-flex items-center gap-1 px-4 py-2.5 rounded-xl bg-brand-700 hover:bg-brand-800 text-white text-xs sm:text-sm font-bold shadow-sm active:scale-95 transition whitespace-nowrap"
            >
              <Plus className="w-4 h-4 shrink-0" />
              {t("customer.addToCart")}
            </button>
          ) : (
            <div className="inline-flex items-center rounded-xl bg-accent-600 text-white shadow-sm overflow-hidden">
              <button
                type="button"
                onClick={() => onDecrement(item)}
                className="px-3.5 py-2.5 hover:bg-accent-700 active:scale-95 transition"
                aria-label="Decrease quantity"
              >
                <Minus className="w-4 h-4" />
              </button>
              <span className="px-3 text-base font-extrabold min-w-[32px] text-center">
                {quantity}
              </span>
              <button
                type="button"
                onClick={() => onAdd(item)}
                className="px-3.5 py-2.5 hover:bg-accent-700 active:scale-95 transition"
                aria-label="Increase quantity"
              >
                <Plus className="w-4 h-4" />
              </button>
            </div>
          )}
        </div>
      </div>
    </article>
  );
};
