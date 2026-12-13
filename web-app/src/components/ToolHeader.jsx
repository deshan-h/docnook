export default function ToolHeader({
  icon: Icon,
  iconClassName = 'bg-indigo-50 text-indigo-600 ring-indigo-100 dark:bg-indigo-950/60 dark:text-indigo-400 dark:ring-indigo-900',
  title,
  description,
  badges = null,
  actions = null,
}) {
  return (
    <div className="flex flex-col gap-3 rounded-lg border border-slate-200 bg-white px-3.5 py-2.5 dark:border-slate-800 dark:bg-slate-900 sm:flex-row sm:items-center sm:justify-between">
      <div className="flex flex-wrap items-center gap-2.5">
        {Icon && (
          <div
            className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-md ring-1 ${iconClassName}`}
          >
            <Icon className="h-4 w-4" />
          </div>
        )}
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-sm font-semibold tracking-tight text-slate-900 dark:text-white sm:text-base">
              {title}
            </h1>
            {badges}
          </div>
          {description && (
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              {description}
            </p>
          )}
        </div>
      </div>

      {actions && (
        <div className="flex flex-wrap items-center gap-1.5">{actions}</div>
      )}
    </div>
  );
}
