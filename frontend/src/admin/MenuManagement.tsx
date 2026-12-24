import React, { useCallback, useEffect, useState } from "react";
import { Plus, Pencil, Trash2, Upload, FolderPlus } from "lucide-react";
import type { Category, MenuItem } from "../types";
import { apiRequest, formatMoney } from "../services/api";
import { VegBadge } from "../components/VegBadge";
import { Modal } from "../components/Modal";
import { useI18n } from "../i18n";

interface MenuManagementProps {
  currencySymbol: string;
  onToast: (type: "success" | "error" | "info", msg: string) => void;
}

const EMPTY_ITEM = {
  category_id: 0,
  name: "",
  description: "",
  price: "199.00",
  discount_percent: "0",
  special_offer_label: "",
  image_url: "",
  is_veg: true,
  is_available: true,
  is_featured: false,
  spice_level: "none" as "none" | "mild" | "medium" | "hot",
  prep_time_minutes: 12,
};

export const MenuManagement: React.FC<MenuManagementProps> = ({
  currencySymbol,
  onToast,
}) => {
  const { t, catName, itemName } = useI18n();
  const [categories, setCategories] = useState<Category[]>([]);
  const [items, setItems] = useState<MenuItem[]>([]);
  const [filterCat, setFilterCat] = useState<number | "all">("all");

  const [itemModalOpen, setItemModalOpen] = useState(false);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [form, setForm] = useState(EMPTY_ITEM);
  const [uploading, setUploading] = useState(false);

  const [catModalOpen, setCatModalOpen] = useState(false);
  const [newCatName, setNewCatName] = useState("");
  const [newCatDesc, setNewCatDesc] = useState("");

  const load = useCallback(async () => {
    const [cats, menu] = await Promise.all([
      apiRequest<Category[]>("/api/menu/categories?include_inactive=true"),
      apiRequest<MenuItem[]>("/api/menu/items"),
    ]);
    setCategories(cats);
    setItems(menu);
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const openCreate = () => {
    setEditingId(null);
    setForm({ ...EMPTY_ITEM, category_id: categories[0]?.id || 0 });
    setItemModalOpen(true);
  };

  const openEdit = (m: MenuItem) => {
    setEditingId(m.id);
    setForm({
      category_id: m.category_id,
      name: m.name,
      description: m.description || "",
      price: String(m.price),
      discount_percent: String(m.discount_percent || 0),
      special_offer_label: m.special_offer_label || "",
      image_url: m.image_url || "",
      is_veg: m.is_veg,
      is_available: m.is_available,
      is_featured: m.is_featured,
      spice_level: m.spice_level,
      prep_time_minutes: m.prep_time_minutes,
    });
    setItemModalOpen(true);
  };

  const handleUploadImage = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    try {
      const fd = new FormData();
      fd.append("file", file);
      const res = await apiRequest<{ image_url: string }>("/api/menu/upload-image", {
        method: "POST",
        body: fd,
      });
      setForm((prev) => ({ ...prev, image_url: res.image_url }));
      onToast("success", "Image saved locally.");
    } catch (err) {
      onToast("error", err instanceof Error ? err.message : "Upload failed.");
    } finally {
      setUploading(false);
    }
  };

  const handleSaveItem = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const payload = {
        ...form,
        category_id: Number(form.category_id),
        price: Number(form.price),
        discount_percent: Number(form.discount_percent || 0),
        special_offer_label: form.special_offer_label.trim() || null,
        image_url: form.image_url.trim() || null,
        prep_time_minutes: Number(form.prep_time_minutes || 12),
      };
      if (editingId) {
        await apiRequest(`/api/menu/items/${editingId}`, {
          method: "PUT",
          body: JSON.stringify(payload),
        });
        onToast("success", "Menu item updated. Past order snapshots remain unchanged.");
      } else {
        await apiRequest("/api/menu/items", {
          method: "POST",
          body: JSON.stringify(payload),
        });
        onToast("success", "Menu item added.");
      }
      setItemModalOpen(false);
      await load();
    } catch (err) {
      onToast("error", err instanceof Error ? err.message : "Save failed.");
    }
  };

  const handleToggleAvail = async (item: MenuItem) => {
    await apiRequest(`/api/menu/items/${item.id}/availability`, { method: "PATCH" });
    onToast("info", `${item.name} marked ${!item.is_available ? "available" : "unavailable"}.`);
    await load();
  };

  const handleDeleteItem = async (item: MenuItem) => {
    if (!window.confirm(`Delete "${item.name}" from menu?`)) return;
    await apiRequest(`/api/menu/items/${item.id}`, { method: "DELETE" });
    onToast("success", "Item deleted.");
    await load();
  };

  const handleCreateCategory = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiRequest("/api/menu/categories", {
        method: "POST",
        body: JSON.stringify({
          name: newCatName,
          description: newCatDesc || undefined,
          display_order: categories.length + 1,
        }),
      });
      setNewCatName("");
      setNewCatDesc("");
      setCatModalOpen(false);
      onToast("success", "Category created.");
      await load();
    } catch (err) {
      onToast("error", err instanceof Error ? err.message : "Failed to create category.");
    }
  };

  const visibleItems =
    filterCat === "all" ? items : items.filter((i) => i.category_id === filterCat);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2 overflow-x-auto no-scrollbar">
          <button
            type="button"
            onClick={() => setFilterCat("all")}
            className={`px-3.5 py-1.5 rounded-xl text-xs font-bold shrink-0 ${
              filterCat === "all"
                ? "bg-brand-700 text-white"
                : "bg-white border border-cream-200 text-stone-700"
            }`}
          >
            {t("common.all")} ({items.length})
          </button>
          {categories.map((c) => (
            <button
              key={c.id}
              type="button"
              onClick={() => setFilterCat(c.id)}
              className={`px-3.5 py-1.5 rounded-xl text-xs font-bold shrink-0 ${
                filterCat === c.id
                  ? "bg-brand-700 text-white"
                  : "bg-white border border-cream-200 text-stone-700"
              }`}
            >
              {catName(c)} ({c.item_count})
            </button>
          ))}
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setCatModalOpen(true)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white border border-cream-300 text-stone-800 text-xs font-bold hover:bg-cream-50"
          >
            <FolderPlus className="w-4 h-4" />
            {t("admin.newCategory")}
          </button>
          <button
            type="button"
            onClick={openCreate}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-accent-600 hover:bg-accent-700 text-white text-xs font-bold"
          >
            <Plus className="w-4 h-4" />
            {t("admin.addDish")}
          </button>
        </div>
      </div>

      <div className="bg-white rounded-2xl border border-cream-200 shadow-card overflow-x-auto">
        <table className="w-full text-sm text-left">
          <thead className="bg-cream-50 text-xs font-bold text-stone-500 uppercase tracking-wide border-b border-cream-200">
            <tr>
              <th className="px-4 py-3">{t("common.item")}</th>
              <th className="px-4 py-3">{t("owner.category")}</th>
              <th className="px-4 py-3">{t("common.price")}</th>
              <th className="px-4 py-3">{t("common.discount")}</th>
              <th className="px-4 py-3">{t("admin.availability")}</th>
              <th className="px-4 py-3 text-right">{t("common.actions")}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-cream-200">
            {visibleItems.map((item) => (
              <tr key={item.id} className="hover:bg-cream-50/70">
                <td className="px-4 py-3">
                  <div className="flex items-center gap-3">
                    {item.image_url ? (
                      <img
                        src={item.image_url}
                        alt={item.name}
                        className="w-11 h-11 rounded-xl object-cover bg-cream-100 shrink-0"
                      />
                    ) : (
                      <div className="w-11 h-11 rounded-xl bg-cream-100 shrink-0" />
                    )}
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5 font-bold text-stone-900">
                        <VegBadge isVeg={item.is_veg} />
                        <span className="truncate">{itemName(item)}</span>
                      </div>
                      {item.special_offer_label && (
                        <span className="text-[10px] font-bold text-accent-700 bg-accent-50 px-1.5 py-0.5 rounded">
                          {item.special_offer_label}
                        </span>
                      )}
                    </div>
                  </div>
                </td>
                <td className="px-4 py-3 text-stone-600">{catName(item.category_name || "")}</td>
                <td className="px-4 py-3 font-bold text-brand-800">
                  {Number(item.price) <= 0 ? (
                    <span className="inline-block px-2 py-0.5 rounded-lg bg-amber-50 border border-amber-300 text-amber-900 text-xs font-extrabold">
                      APS • Ask for Price
                    </span>
                  ) : (
                    <>
                      {formatMoney(item.effective_price, currencySymbol)}
                      {Number(item.discount_percent) > 0 && (
                        <span className="block text-[11px] font-normal text-stone-400 line-through">
                          {formatMoney(item.price, currencySymbol)}
                        </span>
                      )}
                    </>
                  )}
                </td>
                <td className="px-4 py-3 text-stone-600">
                  {Number(item.discount_percent) > 0 ? `${Number(item.discount_percent)}%` : "—"}
                </td>
                <td className="px-4 py-3">
                  <button
                    type="button"
                    onClick={() => void handleToggleAvail(item)}
                    className={`px-3 py-1 rounded-full text-xs font-bold border transition ${
                      item.is_available
                        ? "bg-emerald-50 text-emerald-800 border-emerald-200 hover:bg-emerald-100"
                        : "bg-red-50 text-red-700 border-red-200 hover:bg-red-100"
                    }`}
                  >
                    {item.is_available ? t("common.available") : t("common.soldOut")}
                  </button>
                </td>
                <td className="px-4 py-3 text-right whitespace-nowrap">
                  <button
                    type="button"
                    onClick={() => openEdit(item)}
                    className="p-2 rounded-lg text-stone-600 hover:bg-cream-200 hover:text-brand-800"
                    title="Edit"
                  >
                    <Pencil className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleDeleteItem(item)}
                    className="p-2 rounded-lg text-stone-400 hover:bg-red-50 hover:text-red-600"
                    title="Delete"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Add/Edit Item Modal */}
      <Modal
        open={itemModalOpen}
        onClose={() => setItemModalOpen(false)}
        title={editingId ? "Edit Menu Item" : "Add Menu Item"}
        maxWidth="max-w-xl"
      >
        <form onSubmit={handleSaveItem} className="space-y-4 text-sm">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-bold text-stone-600 mb-1">Dish Name</label>
              <input
                required
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                className="w-full px-3 py-2 rounded-xl border border-cream-300"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-stone-600 mb-1">Category</label>
              <select
                required
                value={form.category_id}
                onChange={(e) => setForm({ ...form, category_id: Number(e.target.value) })}
                className="w-full px-3 py-2 rounded-xl border border-cream-300 bg-white"
              >
                {categories.map((c) => (
                  <option key={c.id} value={c.id}>{c.name}</option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label className="block text-xs font-bold text-stone-600 mb-1">Description</label>
            <textarea
              rows={2}
              value={form.description}
              onChange={(e) => setForm({ ...form, description: e.target.value })}
              className="w-full px-3 py-2 rounded-xl border border-cream-300"
            />
          </div>

          <div className="grid grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-bold text-stone-600 mb-1">Price ({currencySymbol})</label>
              <input
                type="number"
                step="0.01"
                min="0"
                required
                value={form.price}
                onChange={(e) => setForm({ ...form, price: e.target.value })}
                className="w-full px-3 py-2 rounded-xl border border-cream-300"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-stone-600 mb-1">Discount %</label>
              <input
                type="number"
                step="0.5"
                min="0"
                max="90"
                value={form.discount_percent}
                onChange={(e) => setForm({ ...form, discount_percent: e.target.value })}
                className="w-full px-3 py-2 rounded-xl border border-cream-300"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-stone-600 mb-1">Prep (min)</label>
              <input
                type="number"
                min="1"
                value={form.prep_time_minutes}
                onChange={(e) => setForm({ ...form, prep_time_minutes: Number(e.target.value) })}
                className="w-full px-3 py-2 rounded-xl border border-cream-300"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-bold text-stone-600 mb-1">Offer Label (optional)</label>
              <input
                value={form.special_offer_label}
                onChange={(e) => setForm({ ...form, special_offer_label: e.target.value })}
                placeholder="e.g. Chef Special"
                className="w-full px-3 py-2 rounded-xl border border-cream-300"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-stone-600 mb-1">Spice Level</label>
              <select
                value={form.spice_level}
                onChange={(e) =>
                  setForm({
                    ...form,
                    spice_level: e.target.value as "none" | "mild" | "medium" | "hot",
                  })
                }
                className="w-full px-3 py-2 rounded-xl border border-cream-300 bg-white"
              >
                <option value="none">None</option>
                <option value="mild">Mild</option>
                <option value="medium">Medium</option>
                <option value="hot">Hot</option>
              </select>
            </div>
          </div>

          {/* Local image upload */}
          <div className="p-3 rounded-xl bg-cream-50 border border-cream-200 flex items-center gap-3">
            {form.image_url && (
              <img src={form.image_url} alt="preview" className="w-12 h-12 rounded-lg object-cover" />
            )}
            <div className="flex-1 min-w-0">
              <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white border border-cream-300 text-xs font-bold cursor-pointer hover:bg-cream-100">
                <Upload className="w-3.5 h-3.5" />
                {uploading ? "Uploading..." : "Upload Local Image"}
                <input type="file" accept="image/*" onChange={handleUploadImage} className="hidden" />
              </label>
              <div className="text-[11px] text-stone-400 truncate mt-1">
                {form.image_url || "Stored locally in uploads/menu/"}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-6">
            <label className="inline-flex items-center gap-2 text-xs font-bold text-stone-700">
              <input
                type="checkbox"
                checked={form.is_veg}
                onChange={(e) => setForm({ ...form, is_veg: e.target.checked })}
                className="rounded"
              />
              Vegetarian
            </label>
            <label className="inline-flex items-center gap-2 text-xs font-bold text-stone-700">
              <input
                type="checkbox"
                checked={form.is_available}
                onChange={(e) => setForm({ ...form, is_available: e.target.checked })}
                className="rounded"
              />
              Available for ordering
            </label>
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setItemModalOpen(false)}
              className="px-4 py-2 rounded-xl border border-cream-300 font-semibold text-stone-600"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-5 py-2 rounded-xl bg-brand-700 hover:bg-brand-800 text-white font-bold"
            >
              Save Item
            </button>
          </div>
        </form>
      </Modal>

      {/* New Category Modal */}
      <Modal
        open={catModalOpen}
        onClose={() => setCatModalOpen(false)}
        title="Create Food Category"
      >
        <form onSubmit={handleCreateCategory} className="space-y-4">
          <div>
            <label className="block text-xs font-bold text-stone-600 mb-1">Category Name</label>
            <input
              required
              value={newCatName}
              onChange={(e) => setNewCatName(e.target.value)}
              placeholder="e.g. Wood-Fired Pizzas"
              className="w-full px-3 py-2 rounded-xl border border-cream-300 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-bold text-stone-600 mb-1">Description (optional)</label>
            <input
              value={newCatDesc}
              onChange={(e) => setNewCatDesc(e.target.value)}
              className="w-full px-3 py-2 rounded-xl border border-cream-300 text-sm"
            />
          </div>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setCatModalOpen(false)} className="px-4 py-2 rounded-xl border border-cream-300 text-sm font-semibold">
              Cancel
            </button>
            <button type="submit" className="px-5 py-2 rounded-xl bg-brand-700 text-white text-sm font-bold">
              Create
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
};
