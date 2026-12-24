import React, { useState } from "react";
import { Star } from "lucide-react";
import { Modal } from "../components/Modal";

interface FeedbackModalProps {
  open: boolean;
  onClose: () => void;
  onSubmit: (data: { rating: number; food_rating: number; service_rating: number; comment: string }) => Promise<void>;
}

const StarPicker: React.FC<{ value: number; onChange: (n: number) => void; label: string }> = ({
  value,
  onChange,
  label,
}) => (
  <div className="flex items-center justify-between">
    <span className="text-sm font-semibold text-stone-700">{label}</span>
    <div className="flex gap-1">
      {[1, 2, 3, 4, 5].map((n) => (
        <button
          key={n}
          type="button"
          onClick={() => onChange(n)}
          className="p-1 transition hover:scale-110"
        >
          <Star
            className={`w-6 h-6 ${
              n <= value ? "fill-amber-400 text-amber-500" : "text-stone-300"
            }`}
          />
        </button>
      ))}
    </div>
  </div>
);

export const FeedbackModal: React.FC<FeedbackModalProps> = ({ open, onClose, onSubmit }) => {
  const [rating, setRating] = useState(5);
  const [food, setFood] = useState(5);
  const [service, setService] = useState(5);
  const [comment, setComment] = useState("");
  const [saving, setSaving] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await onSubmit({ rating, food_rating: food, service_rating: service, comment });
      setComment("");
      onClose();
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal open={open} onClose={onClose} title="Share Your Experience">
      <form onSubmit={handleSubmit} className="space-y-4">
        <StarPicker label="Overall Experience" value={rating} onChange={setRating} />
        <StarPicker label="Food Quality" value={food} onChange={setFood} />
        <StarPicker label="Service Speed" value={service} onChange={setService} />
        <div>
          <label className="block text-xs font-semibold text-stone-600 mb-1">
            Comments (optional)
          </label>
          <textarea
            value={comment}
            onChange={(e) => setComment(e.target.value)}
            rows={3}
            placeholder="Tell us what you loved or how we can improve..."
            className="w-full rounded-xl border border-cream-300 bg-cream-50 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-brand-700/20"
          />
        </div>
        <button
          type="submit"
          disabled={saving}
          className="w-full py-3 rounded-xl bg-brand-700 hover:bg-brand-800 text-white font-bold text-sm transition"
        >
          {saving ? "Submitting..." : "Submit Feedback"}
        </button>
      </form>
    </Modal>
  );
};
