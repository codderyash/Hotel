import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import en from "./en.json";
import mr from "./mr.json";
import { CATEGORY_MR, ITEM_MR } from "./menuTranslations";
import type { Category, MenuItem, OrderStatus } from "../types";

export type Lang = "en" | "mr";

const STORAGE_KEY = "scanserve_lang";

type Dictionary = typeof en;

const DICTS: Record<Lang, Dictionary> = { en, mr };

interface I18nContextValue {
  lang: Lang;
  setLang: (next: Lang) => void;
  t: (path: string) => string;
  catName: (cat: Pick<Category, "name" | "slug"> | string) => string;
  itemName: (item: Pick<MenuItem, "name"> | string) => string;
  itemDesc: (item: Pick<MenuItem, "name" | "description">) => string;
  statusLabel: (status: OrderStatus) => string;
}

const I18nContext = createContext<I18nContextValue | null>(null);

function resolveKey(dict: Dictionary, path: string): string {
  const parts = path.split(".");
  let current: unknown = dict;
  for (const part of parts) {
    if (current && typeof current === "object" && part in (current as Record<string, unknown>)) {
      current = (current as Record<string, unknown>)[part];
    } else {
      return path;
    }
  }
  return typeof current === "string" ? current : path;
}

export const I18nProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [lang, setLangState] = useState<Lang>(() => {
    try {
      return localStorage.getItem(STORAGE_KEY) === "mr" ? "mr" : "en";
    } catch {
      return "en";
    }
  });

  const setLang = useCallback((next: Lang) => {
    setLangState(next);
    try {
      localStorage.setItem(STORAGE_KEY, next);
    } catch {
      // Ignore private browsing storage error
    }
  }, []);

  useEffect(() => {
    document.documentElement.lang = lang;
  }, [lang]);

  const t = useCallback(
    (path: string): string => {
      const value = resolveKey(DICTS[lang], path);
      if (value === path && lang !== "en") {
        return resolveKey(DICTS.en, path);
      }
      return value;
    },
    [lang]
  );

  const catName = useCallback(
    (cat: Pick<Category, "name" | "slug"> | string): string => {
      if (typeof cat === "string") {
        return lang === "mr" ? CATEGORY_MR[cat] || cat : cat;
      }
      if (lang === "mr") {
        return CATEGORY_MR[cat.slug] || CATEGORY_MR[cat.name] || cat.name;
      }
      return cat.name;
    },
    [lang]
  );

  const itemName = useCallback(
    (item: Pick<MenuItem, "name"> | string): string => {
      const name = typeof item === "string" ? item : item.name;
      if (lang === "mr") {
        return ITEM_MR[name]?.name || name;
      }
      return name;
    },
    [lang]
  );

  const itemDesc = useCallback(
    (item: Pick<MenuItem, "name" | "description">): string => {
      if (lang === "mr" && ITEM_MR[item.name]?.desc) {
        return ITEM_MR[item.name].desc!;
      }
      return item.description || "";
    },
    [lang]
  );

  const statusLabel = useCallback(
    (status: OrderStatus): string => t(`status.${status}`),
    [t]
  );

  const value = useMemo(
    () => ({ lang, setLang, t, catName, itemName, itemDesc, statusLabel }),
    [lang, setLang, t, catName, itemName, itemDesc, statusLabel]
  );

  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
};

export function useI18n(): I18nContextValue {
  const ctx = useContext(I18nContext);
  if (!ctx) {
    throw new Error("useI18n must be used within I18nProvider");
  }
  return ctx;
}
