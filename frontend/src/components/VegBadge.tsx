import React from "react";

interface VegBadgeProps {
  isVeg: boolean;
  showLabel?: boolean;
}

export const VegBadge: React.FC<VegBadgeProps> = ({ isVeg, showLabel = false }) => {
  const color = isVeg ? "border-emerald-700" : "border-red-600";
  const dot = isVeg ? "bg-emerald-700" : "bg-red-600";
  return (
    <span className="inline-flex items-center gap-1.5" title={isVeg ? "Vegetarian" : "Non-Vegetarian"}>
      <span
        className={`w-4 h-4 rounded-[3px] border-[1.5px] ${color} inline-flex items-center justify-center bg-white shrink-0`}
      >
        <span className={`w-2 h-2 rounded-full ${dot}`} />
      </span>
      {showLabel && (
        <span className={`text-xs font-medium ${isVeg ? "text-emerald-800" : "text-red-700"}`}>
          {isVeg ? "Veg" : "Non-Veg"}
        </span>
      )}
    </span>
  );
};
