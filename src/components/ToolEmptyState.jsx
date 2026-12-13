import { FileUp } from 'lucide-react';

const TONE_CLASSES = {
  indigo:
    'bg-indigo-50 text-indigo-600 ring-indigo-100 dark:bg-indigo-950/60 dark:text-indigo-400 dark:ring-indigo-900',
  sky: 'bg-sky-50 text-sky-600 ring-sky-100 dark:bg-sky-950/60 dark:text-sky-400 dark:ring-sky-900',
  violet:
    'bg-violet-50 text-violet-600 ring-violet-100 dark:bg-violet-950/60 dark:text-violet-400 dark:ring-violet-900',
  blue: 'bg-blue-50 text-blue-600 ring-blue-100 dark:bg-blue-950/60 dark:text-blue-400 dark:ring-blue-900',
  rose: 'bg-rose-50 text-rose-600 ring-rose-100 dark:bg-rose-950/60 dark:text-rose-400 dark:ring-rose-900',
  teal: 'bg-teal-50 text-teal-600 ring-teal-100 dark:bg-teal-950/60 dark:text-teal-400 dark:ring-teal-900',
  emerald:
    'bg-emerald-50 text-emerald-600 ring-emerald-100 dark:bg-emerald-950/60 dark:text-emerald-400 dark:ring-emerald-900',
  amber:
    'bg-amber-50 text-amber-600 ring-amber-100 dark:bg-amber-950/60 dark:text-amber-400 dark:ring-amber-900',
};

/**
 * Reusable centered empty-state dropzone prompt for browser tools.
 */
export default function ToolEmptyState({
  icon: Icon,
  tone = 'indigo',
  title,
  description,
  actionLabel,
  onAction,
  actionIcon: ActionIcon = FileUp,
  secondaryAction = null,
  className = '',
}) {
  const toneClass = TONE_CLASSES[tone] || TONE_CLASSES.indigo;

  return (
    <div
      className={`flex h-full min-h-80 flex-col items-center justify-center rounded-lg border-2 border-dashed border-slate-300 bg-slate-50/60 p-8 text-center dark:border-slate-700 dark:bg-slate-950/40 ${className}`}
    >
      {Icon && (
        <div
          className={`mb-3 flex h-14 w-14 items-center justify-center rounded-lg ring-1 ${toneClass}`}
        >
          <Icon className="h-7 w-7" />
        </div>
      )}
      <h3 className="text-base font-bold text-slate-800 dark:text-slate-100">
        {title}
      </h3>
      {description && (
        <p className="mt-1 max-w-md text-xs text-slate-500 dark:text-slate-400">
          {description}
        </p>
      )}
      <div className="mt-4 flex flex-wrap justify-center gap-2">
        <button
          type="button"
          onClick={onAction}
          className="inline-flex cursor-pointer items-center gap-2 rounded-md bg-indigo-600 px-4 py-2 text-xs font-bold text-white transition hover:bg-indigo-700"
        >
          {ActionIcon && <ActionIcon className="h-4 w-4" />}
          {actionLabel}
        </button>
        {secondaryAction}
      </div>
    </div>
  );
}
