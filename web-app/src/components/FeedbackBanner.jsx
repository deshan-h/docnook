import { AlertCircle, CheckCircle2, X } from 'lucide-react';

export default function FeedbackBanner({ feedback, onDismiss }) {
  if (!feedback) return null;

  const isError = feedback.type === 'error';

  return (
    <div
      role="status"
      className={`flex items-center justify-between gap-3 rounded-md border px-3 py-2 text-xs font-medium ${
        isError
          ? 'border-rose-200 bg-rose-50 text-rose-800 dark:border-rose-900 dark:bg-rose-950/60 dark:text-rose-200'
          : 'border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-900 dark:bg-emerald-950/60 dark:text-emerald-200'
      }`}
    >
      <div className="flex items-center gap-2">
        {isError ? (
          <AlertCircle className="h-3.5 w-3.5 shrink-0" />
        ) : (
          <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
        )}
        <span>{feedback.message}</span>
      </div>
      {onDismiss && (
        <button
          type="button"
          onClick={onDismiss}
          aria-label="Dismiss message"
          className="cursor-pointer rounded p-0.5 opacity-70 hover:opacity-100"
        >
          <X className="h-3.5 w-3.5" />
        </button>
      )}
    </div>
  );
}
