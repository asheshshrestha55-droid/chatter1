import { Flag, X } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import type { ReportReason } from '../shared/types';

interface ReportModalProps {
  targetType: 'post' | 'message' | 'user';
  targetLabel: string;
  onSubmit: (reason: ReportReason, details: string) => Promise<void>;
  onClose: () => void;
}

const REASONS: { value: ReportReason; label: string }[] = [
  { value: 'spam', label: 'Spam or unwanted solicitation' },
  { value: 'harassment', label: 'Harassment or abusive behavior' },
  { value: 'inappropriate', label: 'Inappropriate or unsafe content' },
  { value: 'other', label: 'Other policy concern' },
];

export function ReportModal({
  targetType,
  targetLabel,
  onSubmit,
  onClose,
}: ReportModalProps) {
  const [reason, setReason] = useState<ReportReason>('inappropriate');
  const [details, setDetails] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setIsSubmitting(true);
    try {
      await onSubmit(reason, details.trim());
      onClose();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to send report.');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="report-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-xs"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-md overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xl dark:border-[#3A3B3C] dark:bg-[#242526]"
      >
        <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4 dark:border-[#3A3B3C]">
          <div className="flex items-center gap-2">
            <Flag className="h-4.5 w-4.5 text-[#DC2626]" />
            <h2
              id="report-modal-title"
              className="font-display text-base font-bold text-[#050505] dark:text-[#E4E6EB]"
            >
              Report {targetType}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close report dialog"
            className="flex h-8 w-8 items-center justify-center rounded-full text-[#65676B] hover:bg-[#F0F2F5] dark:text-[#B0B3B8] dark:hover:bg-[#3A3B3C]"
          >
            <X className="h-4.5 w-4.5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4 p-5">
          <p className="text-xs text-[#65676B] dark:text-[#B0B3B8]">
            Submitting a report for <span className="font-semibold text-[#050505] dark:text-[#E4E6EB]">{targetLabel}</span> sends it to the Chatter Admin moderation queue.
          </p>

          {errorMsg && (
            <div
              role="alert"
              className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs font-medium text-red-700 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-300"
            >
              {errorMsg}
            </div>
          )}

          <div className="space-y-2">
            <label className="block text-xs font-semibold text-[#050505] dark:text-[#E4E6EB]">
              Reason
            </label>
            {REASONS.map((item) => (
              <label
                key={item.value}
                className="flex cursor-pointer items-center gap-2.5 rounded-xl border border-slate-200 px-3 py-2 text-xs text-[#050505] hover:bg-[#F7F8FA] dark:border-[#3A3B3C] dark:text-[#E4E6EB] dark:hover:bg-[#3A3B3C]/40"
              >
                <input
                  type="radio"
                  name="report-reason"
                  value={item.value}
                  checked={reason === item.value}
                  onChange={() => setReason(item.value)}
                  className="accent-[#0084FF]"
                />
                <span>{item.label}</span>
              </label>
            ))}
          </div>

          <div>
            <label
              htmlFor="report-details"
              className="mb-1 block text-xs font-semibold text-[#050505] dark:text-[#E4E6EB]"
            >
              Additional context (optional)
            </label>
            <textarea
              id="report-details"
              rows={2}
              value={details}
              onChange={(e) => setDetails(e.target.value)}
              placeholder="Share any details helpful for moderators..."
              className="w-full resize-none rounded-xl border border-slate-200 bg-[#F7F8FA] px-3 py-2 text-xs text-[#050505] focus:border-[#0084FF] focus:bg-white focus:outline-none dark:border-[#3A3B3C] dark:bg-[#18191A] dark:text-[#E4E6EB]"
            />
          </div>

          <div className="flex items-center justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl px-3.5 py-2 text-xs font-semibold text-[#65676B] hover:bg-[#F0F2F5] dark:text-[#B0B3B8] dark:hover:bg-[#3A3B3C]"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isSubmitting}
              className="rounded-xl bg-[#DC2626] px-4 py-2 text-xs font-semibold text-white hover:bg-[#B91C1C] disabled:opacity-50"
            >
              {isSubmitting ? 'Submitting...' : 'Submit report'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
