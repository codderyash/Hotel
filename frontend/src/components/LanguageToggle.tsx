import React from "react";
import { useI18n } from "../i18n/I18nContext";

interface LanguageToggleProps {
  dark?: boolean;
}

/** Consistent top-right English | मराठी switcher saved per device in localStorage. */
export const LanguageToggle: React.FC<LanguageToggleProps> = ({ dark = false }) => {
  const { lang, setLang } = useI18n();

  return (
    <div
      className={`inline-flex items-center rounded-xl p-0.5 text-xs font-extrabold shrink-0 border ${
        dark
          ? "bg-black/25 border-white/15"
          : "bg-cream-100 border-cream-300"
      }`}
      role="group"
      aria-label="Language switcher"
    >
      <button
        type="button"
        onClick={() => setLang("en")}
        className={`px-2.5 py-1.5 rounded-lg transition whitespace-nowrap ${
          lang === "en"
            ? dark
              ? "bg-white text-brand-900 shadow-sm"
              : "bg-brand-700 text-white shadow-sm"
            : dark
              ? "text-white/80 hover:text-white"
              : "text-stone-600 hover:text-stone-900"
        }`}
      >
        English
      </button>
      <button
        type="button"
        onClick={() => setLang("mr")}
        className={`px-2.5 py-1.5 rounded-lg transition whitespace-nowrap ${
          lang === "mr"
            ? dark
              ? "bg-white text-brand-900 shadow-sm"
              : "bg-brand-700 text-white shadow-sm"
            : dark
              ? "text-white/80 hover:text-white"
              : "text-stone-600 hover:text-stone-900"
        }`}
      >
        मराठी
      </button>
    </div>
  );
};
