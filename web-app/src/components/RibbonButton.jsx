export default function RibbonButton({
  icon,
  label,
  onClick,
  disabled = false,
  accent = 'text-slate-700 dark:text-slate-200',
  primary = false,
  active = false,
  spinning = false,
  title,
}) {
  const Icon = icon;
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={onClick}
      title={title || label}
      className={`flex min-w-12 cursor-pointer flex-col items-center justify-center gap-1 rounded-md px-2 py-1 transition disabled:cursor-not-allowed disabled:opacity-40 ${
        primary
          ? 'bg-indigo-600 text-white shadow-xs hover:bg-indigo-700'
          : active
            ? 'bg-indigo-50 text-indigo-700 ring-1 ring-indigo-300 dark:bg-indigo-950/70 dark:text-indigo-200 dark:ring-indigo-700'
            : 'text-slate-700 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-800'
      }`}
    >
      <Icon
        className={`h-4 w-4 ${
          primary ? 'text-white' : active ? 'text-indigo-600 dark:text-indigo-400' : accent
        } ${spinning ? 'animate-spin' : ''}`}
      />
      <span className="whitespace-nowrap text-[10.5px] font-semibold leading-none">
        {label}
      </span>
    </button>
  );
}
