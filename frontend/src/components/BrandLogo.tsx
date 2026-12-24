import React from "react";

interface BrandLogoProps {
  restaurantName?: string;
  marathiName?: string;
  logoUrl?: string | null;
  dark?: boolean;
  compact?: boolean;
}

export const DEFAULT_LOGO_URL = "/uploads/logos/shree-prasad-logo.png";

/**
 * Displays the unified restaurant logo across the entire app
 * (falls back to the local bundled restaurant logo when no custom upload is set).
 */
export const BrandLogo: React.FC<BrandLogoProps> = ({
  restaurantName = "Shree Prasad Khanaval",
  marathiName = "श्री प्रसाद खानावळ",
  logoUrl = null,
  dark = false,
  compact = false,
}) => {
  const rawSrc = logoUrl || DEFAULT_LOGO_URL;
  const src = rawSrc.includes("?") ? rawSrc : `${rawSrc}?v=2.4.1`;

  return (
    <div className="flex items-center gap-3 select-none min-w-0">
      <img
        src={src}
        alt={restaurantName}
        className="w-11 h-11 rounded-xl object-contain bg-black p-0.5 shrink-0 shadow-sm border border-amber-500/40"
      />

      {!compact && (
        <div className="leading-tight min-w-0">
          <div
            className={`font-extrabold text-base sm:text-lg tracking-tight truncate ${
              dark ? "text-white" : "text-brand-800"
            }`}
          >
            {restaurantName}
          </div>
          {marathiName && (
            <div
              className={`text-xs font-semibold truncate ${
                dark ? "text-amber-200" : "text-accent-700"
              }`}
            >
              {marathiName}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
