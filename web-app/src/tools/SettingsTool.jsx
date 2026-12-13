import { Monitor, Moon, Settings, Sun } from 'lucide-react';
import ToolHeader from '../components/ToolHeader';

export default function SettingsTool({ themeMode, onChangeTheme }) {
  const themeOptions = [
    {
      id: 'light',
      label: 'Light Mode',
      desc: 'Bright workspace with clean slate contrast',
      icon: Sun,
    },
    {
      id: 'dark',
      label: 'Dark Mode',
      desc: 'Low-glare dark surfaces for long print shifts',
      icon: Moon,
    },
    {
      id: 'system',
      label: 'System Default',
      desc: 'Automatically matches your Windows theme',
      icon: Monitor,
    },
  ];

  return (
    <div className="w-full space-y-3">
      <ToolHeader
        icon={Settings}
        title="Settings"
        description="Customize application appearance."
      />

      {/* Appearance Section */}
      <section className="rounded-lg border border-slate-200 bg-white p-5 shadow-xs dark:border-slate-800 dark:bg-slate-900 sm:p-6">
        <div className="mb-4 border-b border-slate-100 pb-3 dark:border-slate-800">
          <h2 className="text-sm font-bold uppercase tracking-wider text-slate-800 dark:text-slate-200">
            Appearance
          </h2>
          <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
            Choose Light Mode, Dark Mode, or match your system preference.
          </p>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          {themeOptions.map((option) => {
            const Icon = option.icon;
            const active = themeMode === option.id;
            return (
              <button
                key={option.id}
                type="button"
                onClick={() => onChangeTheme(option.id)}
                className={`flex cursor-pointer flex-col items-start rounded-lg border p-4 text-left transition ${
                  active
                    ? 'border-indigo-600 bg-indigo-50/70 ring-1 ring-indigo-600 dark:border-indigo-500 dark:bg-indigo-950/50 dark:ring-indigo-500'
                    : 'border-slate-200 bg-slate-50/60 hover:border-slate-300 dark:border-slate-800 dark:bg-slate-950/50 dark:hover:border-slate-700'
                }`}
              >
                <div className="mb-3 flex w-full items-center justify-between">
                  <div
                    className={`flex h-9 w-9 items-center justify-center rounded-md ${
                      active
                        ? 'bg-indigo-600 text-white'
                        : 'bg-white text-slate-600 ring-1 ring-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:ring-slate-700'
                    }`}
                  >
                    <Icon className="h-4 w-4" />
                  </div>
                  {active && (
                    <span className="rounded bg-indigo-600 px-2 py-0.5 text-[10px] font-bold uppercase text-white">
                      Active
                    </span>
                  )}
                </div>
                <div className="text-sm font-bold text-slate-900 dark:text-white">
                  {option.label}
                </div>
                <div className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                  {option.desc}
                </div>
              </button>
            );
          })}
        </div>
      </section>
    </div>
  );
}
