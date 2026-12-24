import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Bell,
  Receipt,
  Search,
  ShoppingBag,
  UtensilsCrossed,
  MapPin,
} from "lucide-react";
import type {
  CartItem,
  Category,
  MenuItem,
  Order,
  Restaurant,
  TableSessionResolve,
} from "../types";
import { useI18n } from "../i18n";
import { apiRequest, formatMoney, generateIdempotencyKey } from "../services/api";
import { ReconnectingWebSocket } from "../services/ws";
import { MenuItemCard } from "./MenuItemCard";
import { CartDrawer } from "./CartDrawer";
import { BrandLogo } from "../components/BrandLogo";
import { LanguageToggle } from "../components/LanguageToggle";
import { VegBadge } from "../components/VegBadge";

interface CustomerAppProps {
  onToast: (type: "success" | "error" | "info", message: string) => void;
}

export const CustomerApp: React.FC<CustomerAppProps> = ({ onToast }) => {
  const { t, lang, catName, itemName } = useI18n();
  const params = useMemo(() => new URLSearchParams(window.location.search), []);
  const tableParam = Number(params.get("table") || "1");
  const tokenParam = params.get("token") || undefined;

  const [session, setSession] = useState<TableSessionResolve | null>(null);
  const [restaurant, setRestaurant] = useState<Restaurant | null>(null);
  const [categories, setCategories] = useState<Category[]>([]);
  const [menuItems, setMenuItems] = useState<MenuItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [selectedCategory, setSelectedCategory] = useState<number | "all">("all");
  const [vegFilter, setVegFilter] = useState<"all" | "veg" | "nonveg">("all");
  const [search, setSearch] = useState("");

  const [cart, setCart] = useState<CartItem[]>([]);
  const [cartOpen, setCartOpen] = useState(false);
  const [orderNotes, setOrderNotes] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const checkoutKeyRef = useRef<string>(generateIdempotencyKey());
  const [requestBusy, setRequestBusy] = useState(false);

  useEffect(() => {
    let active = true;
    const init = async () => {
      try {
        setLoading(true);
        const query = new URLSearchParams({ table: String(tableParam) });
        if (tokenParam) query.set("token", tokenParam);

        const [resolved, cats, items] = await Promise.all([
          apiRequest<TableSessionResolve>(`/api/tables/resolve?${query.toString()}`),
          apiRequest<Category[]>("/api/menu/categories"),
          apiRequest<MenuItem[]>("/api/menu/items"),
        ]);
        if (!active) return;
        setSession(resolved);
        setRestaurant(resolved.restaurant);
        setCategories(cats);
        setMenuItems(items);
      } catch (err) {
        if (!active) return;
        setError(err instanceof Error ? err.message : t("common.errorGeneric"));
      } finally {
        if (active) setLoading(false);
      }
    };
    void init();
    return () => {
      active = false;
    };
  }, [tableParam, tokenParam, t]);

  useEffect(() => {
    if (!session) return;
    const ws = new ReconnectingWebSocket(
      `/ws/customer/${encodeURIComponent(session.session_token)}?table=${session.table_number}`,
      (msg) => {
        if (msg.event === "order_updated") {
          const st = String((msg.data as { status?: string }).status || "");
          if (st === "ready") {
            onToast("success", t("customer.orderReadyToast"));
          }
        }
      }
    );
    return () => {
      ws.close();
    };
  }, [session, onToast, t]);

  const filteredItems = useMemo(() => {
    return menuItems.filter((item) => {
      if (selectedCategory !== "all" && item.category_id !== selectedCategory) {
        return false;
      }
      if (vegFilter === "veg" && !item.is_veg) return false;
      if (vegFilter === "nonveg" && item.is_veg) return false;
      if (search.trim()) {
        const q = search.trim().toLowerCase();
        return (
          item.name.toLowerCase().includes(q) ||
          itemName(item).toLowerCase().includes(q) ||
          (item.category_name || "").toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [menuItems, selectedCategory, vegFilter, search, itemName]);

  const cartQtyMap = useMemo(() => {
    const map: Record<number, number> = {};
    cart.forEach((c) => {
      map[c.menuItem.id] = c.quantity;
    });
    return map;
  }, [cart]);

  const cartCount = cart.reduce((s, c) => s + c.quantity, 0);
  const cartTotal = cart.reduce(
    (s, c) => s + Number(c.menuItem.effective_price) * c.quantity,
    0
  );

  const handleAdd = useCallback((item: MenuItem) => {
    setCart((prev) => {
      const idx = prev.findIndex((c) => c.menuItem.id === item.id);
      if (idx >= 0) {
        return prev.map((c, i) =>
          i === idx ? { ...c, quantity: c.quantity + 1 } : c
        );
      }
      return [...prev, { menuItem: item, quantity: 1, specialInstructions: "" }];
    });
  }, []);

  const handleUpdateQty = useCallback((menuItemId: number, delta: number) => {
    setCart((prev) =>
      prev
        .map((c) =>
          c.menuItem.id === menuItemId ? { ...c, quantity: c.quantity + delta } : c
        )
        .filter((c) => c.quantity > 0)
    );
  }, []);

  const handlePlaceOrder = async () => {
    if (!session || cart.length === 0 || submitting) return;
    setSubmitting(true);
    try {
      const placed = await apiRequest<Order>("/api/orders/customer", {
        method: "POST",
        body: JSON.stringify({
          table_number: session.table_number,
          table_token: tokenParam,
          session_token: session.session_token,
          idempotency_key: checkoutKeyRef.current,
          notes: orderNotes.trim() || undefined,
          items: cart.map((c) => ({
            menu_item_id: c.menuItem.id,
            quantity: c.quantity,
          })),
        }),
      });
      setCart([]);
      setOrderNotes("");
      setCartOpen(false);
      checkoutKeyRef.current = generateIdempotencyKey();
      onToast(
        "success",
        placed.duplicate
          ? t("customer.orderAlreadySent")
          : `${t("customer.orderSent")} (${placed.order_code})`
      );
    } catch (err) {
      onToast("error", err instanceof Error ? err.message : t("common.errorGeneric"));
      try {
        const refreshed = await apiRequest<MenuItem[]>("/api/menu/items");
        setMenuItems(refreshed);
      } catch {
        // Ignore refresh error
      }
    } finally {
      setSubmitting(false);
    }
  };

  const sendWaiterRequest = async (requestType: "call_waiter" | "request_bill") => {
    if (!session || requestBusy) return;
    setRequestBusy(true);
    try {
      await apiRequest("/api/requests", {
        method: "POST",
        body: JSON.stringify({
          table_number: session.table_number,
          table_token: tokenParam,
          session_token: session.session_token,
          request_type: requestType,
        }),
      });
      onToast(
        "success",
        requestType === "request_bill"
          ? t("customer.billRequested")
          : t("customer.waiterCalled")
      );
    } catch (err) {
      onToast("error", err instanceof Error ? err.message : t("common.errorGeneric"));
    } finally {
      setRequestBusy(false);
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-cream-100 flex flex-col items-center justify-center p-6 text-center">
        <div className="fixed top-4 right-4"><LanguageToggle /></div>
        <BrandLogo />
        <p className="mt-4 text-base font-medium text-stone-600">
          {t("customer.loadingMenu")} {tableParam}...
        </p>
      </div>
    );
  }

  if (error || !restaurant || !session) {
    return (
      <div className="min-h-screen bg-cream-100 flex flex-col items-center justify-center p-6 text-center">
        <div className="fixed top-4 right-4"><LanguageToggle /></div>
        <BrandLogo />
        <div className="mt-6 max-w-md bg-white rounded-2xl p-6 border border-cream-200 shadow-card">
          <h2 className="font-bold text-stone-900 text-lg mb-2">{t("customer.cannotOpenTitle")}</h2>
          <p className="text-sm text-stone-600 mb-3">{error || t("common.errorGeneric")}</p>
          <p className="text-xs text-stone-500">{t("customer.cannotOpenHint")}</p>
        </div>
      </div>
    );
  }

  const sym = restaurant.currency_symbol || "₹";

  return (
    <div className="min-h-screen bg-cream-100 pb-28">
      <header className="bg-brand-800 text-white sticky top-0 z-30 shadow-sm border-b-4 border-accent-600">
        <div className="max-w-2xl md:max-w-4xl lg:max-w-5xl mx-auto px-3 sm:px-4 py-2.5 sm:py-3 flex items-center justify-between gap-2 flex-wrap">
          <div className="min-w-0 flex-1">
            <BrandLogo
              restaurantName={restaurant.name}
              marathiName={restaurant.tagline}
              logoUrl={restaurant.logo_url}
              dark
            />
          </div>

          <div className="flex flex-col items-end gap-1.5 shrink-0">
            <LanguageToggle dark />
            <div className="inline-flex items-center gap-1 bg-accent-600 px-2.5 sm:px-3 py-1 rounded-lg font-extrabold text-xs sm:text-sm whitespace-nowrap">
              <MapPin className="w-3.5 h-3.5" />
              {t("common.table")} {session.table_number}
            </div>
          </div>
        </div>

        {/* Simple 3-button row: Menu / Call Waiter / Request Bill */}
        <div className="bg-brand-900/70 border-t border-white/10">
          <div className="max-w-2xl md:max-w-4xl lg:max-w-5xl mx-auto px-2.5 sm:px-4 py-2 grid grid-cols-3 gap-1.5 sm:gap-2">
            <div className="flex items-center justify-center gap-1.5 py-2 px-2 rounded-xl bg-white text-brand-900 text-xs font-bold text-center">
              <UtensilsCrossed className="w-3.5 h-3.5 shrink-0" />
              <span className="leading-tight">{t("customer.menu")}</span>
            </div>

            <button
              type="button"
              disabled={requestBusy}
              onClick={() => void sendWaiterRequest("call_waiter")}
              className="flex items-center justify-center gap-1.5 py-2 px-2 rounded-xl bg-white/10 hover:bg-white/20 text-white text-xs font-bold transition"
            >
              <Bell className="w-3.5 h-3.5 text-amber-300 shrink-0" />
              <span className="leading-tight">{t("customer.callWaiter")}</span>
            </button>

            <button
              type="button"
              disabled={requestBusy}
              onClick={() => void sendWaiterRequest("request_bill")}
              className="flex items-center justify-center gap-1.5 py-2 px-2 rounded-xl bg-white/10 hover:bg-white/20 text-white text-xs font-bold transition"
            >
              <Receipt className="w-3.5 h-3.5 text-emerald-300 shrink-0" />
              <span className="leading-tight">{t("customer.requestBill")}</span>
            </button>
          </div>
        </div>
      </header>

      <main className="max-w-2xl md:max-w-4xl lg:max-w-5xl mx-auto px-3 sm:px-4 pt-4">
        <div className="mb-3 px-3.5 py-2.5 rounded-xl bg-accent-50 border border-accent-200 text-xs font-semibold text-accent-900 text-center space-y-0.5">
          <div>
            {lang === "mr"
              ? "मोदक आणि पुरणपोळीच्या ऑर्डर स्वीकारल्या जातील."
              : "Orders for Modak and Puran Poli are accepted."}
          </div>
          <div className="text-[11px] font-medium text-accent-800">
            {lang === "mr"
              ? "सर्व अन्न (पदार्थ) सनफ्लॉवर ऑईल आणि बटरमध्ये बनवले जाते."
              : "All food items are prepared using sunflower oil and butter."}
          </div>
        </div>

        <div className="space-y-3 mb-4">
          <div className="relative">
            <Search className="w-4 h-4 text-stone-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={t("customer.searchPlaceholder")}
              className="w-full pl-10 pr-4 py-3 rounded-2xl bg-white border border-cream-300 text-base focus:outline-none focus:border-brand-700"
            />
          </div>

          <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-1">
            <button
              type="button"
              onClick={() => setVegFilter("all")}
              className={`px-4 py-2 rounded-xl text-xs font-bold border shrink-0 ${
                vegFilter === "all"
                  ? "bg-brand-700 text-white border-brand-700"
                  : "bg-white text-stone-700 border-cream-300"
              }`}
            >
              {t("common.all")}
            </button>
            <button
              type="button"
              onClick={() => setVegFilter(vegFilter === "veg" ? "all" : "veg")}
              className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-bold border shrink-0 ${
                vegFilter === "veg"
                  ? "bg-emerald-50 text-emerald-900 border-emerald-700"
                  : "bg-white text-stone-700 border-cream-300"
              }`}
            >
              <VegBadge isVeg={true} /> {t("common.veg")}
            </button>
            <button
              type="button"
              onClick={() => setVegFilter(vegFilter === "nonveg" ? "all" : "nonveg")}
              className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-bold border shrink-0 ${
                vegFilter === "nonveg"
                  ? "bg-red-50 text-red-900 border-red-600"
                  : "bg-white text-stone-700 border-cream-300"
              }`}
            >
              <VegBadge isVeg={false} /> {t("common.nonVeg")}
            </button>
          </div>

          <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-1">
            <button
              type="button"
              onClick={() => setSelectedCategory("all")}
              className={`px-4 py-2 rounded-xl text-sm font-bold shrink-0 ${
                selectedCategory === "all"
                  ? "bg-accent-600 text-white"
                  : "bg-cream-200 text-stone-800"
              }`}
            >
              {t("common.all")}
            </button>
            {categories.map((cat) => (
              <button
                key={cat.id}
                type="button"
                onClick={() => setSelectedCategory(cat.id)}
                className={`px-4 py-2 rounded-xl text-sm font-bold shrink-0 ${
                  selectedCategory === cat.id
                    ? "bg-accent-600 text-white"
                    : "bg-cream-200 text-stone-800"
                }`}
              >
                {catName(cat)}
              </button>
            ))}
          </div>
        </div>

        {filteredItems.length === 0 ? (
          <div className="bg-white rounded-2xl border border-cream-200 p-10 text-center text-stone-500 font-medium">
            {t("customer.noItemsFound")}
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3 sm:gap-3.5">
            {filteredItems.map((item) => (
              <MenuItemCard
                key={item.id}
                item={item}
                currencySymbol={sym}
                quantity={cartQtyMap[item.id] || 0}
                onAdd={handleAdd}
                onDecrement={(m) => handleUpdateQty(m.id, -1)}
              />
            ))}
          </div>
        )}

        <footer className="mt-10 bg-white rounded-2xl border border-cream-200 p-4 text-center text-xs text-stone-600 space-y-1.5 shadow-card">
          <div className="font-extrabold text-brand-900 text-sm">
            Shree Prasad Khanaval • श्री प्रसाद खानावळ
          </div>
          <div>
            {lang === "mr"
              ? "मोदक आणि पुरणपोळीच्या ऑर्डर स्वीकारल्या जातील."
              : "Orders for Modak and Puran Poli are accepted."}
          </div>
          <div className="text-[11px] text-stone-500">
            {lang === "mr"
              ? "सर्व अन्न (पदार्थ) सनफ्लॉवर ऑईल आणि बटरमध्ये बनवले जाते."
              : "All food items are prepared using sunflower oil and butter."}
          </div>
          <div className="pt-1 border-t border-cream-200 text-[11px] text-stone-700 font-semibold">
            {lang === "mr" ? "प्रोप्रायटर: निधी निलेश राणे" : "Proprietor: Nidhi Nilesh Rane"}
            {" • "}
            <a href="tel:9881759358" className="text-brand-800 hover:underline">9881759358</a>
            {" / "}
            <a href="tel:7875075549" className="text-brand-800 hover:underline">7875075549</a>
          </div>
          <div className="text-[11px] text-stone-400">{t("common.poweredBy")}</div>
        </footer>
      </main>

      {cartCount > 0 && (
        <div className="fixed bottom-[max(1rem,env(safe-area-inset-bottom))] left-0 right-0 z-40 px-3 sm:px-4">
          <button
            type="button"
            onClick={() => setCartOpen(true)}
            className="max-w-2xl md:max-w-4xl lg:max-w-5xl mx-auto w-full bg-accent-600 hover:bg-accent-700 text-white rounded-2xl px-4 sm:px-5 py-3.5 sm:py-4 shadow-xl flex items-center justify-between gap-2 active:scale-[0.99] transition"
          >
            <div className="text-left">
              <div className="text-xs font-bold text-amber-100">
                {cartCount} {t("customer.itemsSelected")}
              </div>
              <div className="font-extrabold text-xl leading-tight">
                {formatMoney(cartTotal, sym)}
              </div>
            </div>
            <span className="inline-flex items-center gap-2 font-extrabold text-base bg-black/15 px-4 py-2 rounded-xl">
              {t("customer.viewCart")}
              <ShoppingBag className="w-5 h-5" />
            </span>
          </button>
        </div>
      )}

      <CartDrawer
        open={cartOpen}
        onClose={() => setCartOpen(false)}
        cart={cart}
        restaurant={restaurant}
        tableNumber={session.table_number}
        orderNotes={orderNotes}
        submitting={submitting}
        onChangeNotes={setOrderNotes}
        onUpdateQty={handleUpdateQty}
        onRemoveItem={(id) => setCart((prev) => prev.filter((c) => c.menuItem.id !== id))}
        onPlaceOrder={() => void handlePlaceOrder()}
      />
    </div>
  );
};
