import {
  Check,
  CheckCircle2,
  Cloud,
  Copy,
  Loader2,
  Monitor,
  Moon,
  RefreshCw,
  Settings,
  Sun,
  TriangleAlert,
} from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import ToolHeader from '../components/ToolHeader';
import { isSupabaseConfigured, supabaseUrl } from '../lib/supabaseClient';
import {
  fetchCloudPrintLogs,
  getDeviceName,
  PRINT_JOBS_MIGRATION_SQL,
  setDeviceName,
} from '../utils/printSync';

export default function SettingsTool({ themeMode, onChangeTheme }) {
  const [deviceLabel, setDeviceLabel] = useState(() => getDeviceName());
  const [cloudStatus, setCloudStatus] = useState({
    checking: true,
    ok: false,
    tableMissing: false,
    count: 0,
    error: null,
  });
  const [copiedSql, setCopiedSql] = useState(false);

  const checkCloud = useCallback(async () => {
    setCloudStatus((prev) => ({ ...prev, checking: true }));
    const res = await fetchCloudPrintLogs(1000);
    setCloudStatus({
      checking: false,
      ok: res.ok,
      tableMissing: Boolean(res.tableMissing),
      count: res.logs?.length || 0,
      error: res.error || null,
    });
  }, []);

  useEffect(() => {
    let active = true;
    fetchCloudPrintLogs(1000).then((res) => {
      if (!active) return;
      setCloudStatus({
        checking: false,
        ok: res.ok,
        tableMissing: Boolean(res.tableMissing),
        count: res.logs?.length || 0,
        error: res.error || null,
      });
    });
    return () => {
      active = false;
    };
  }, []);

  const handleSaveDeviceName = (value) => {
    setDeviceLabel(value);
    setDeviceName(value);
  };

  const handleCopySql = async () => {
    try {
      await navigator.clipboard.writeText(PRINT_JOBS_MIGRATION_SQL);
      setCopiedSql(true);
      setTimeout(() => setCopiedSql(false), 2000);
    } catch {
      // ignore clipboard errors
    }
  };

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
    <div className="mx-auto max-w-4xl space-y-6">
      <ToolHeader
        icon={Settings}
        title="Settings"
        description="Customize appearance and manage Supabase cloud print tracking."
      />

      {/* Appearance Section */}
      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs dark:border-slate-800 dark:bg-slate-900 sm:p-6">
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
                className={`flex cursor-pointer flex-col items-start rounded-2xl border p-4 text-left transition ${
                  active
                    ? 'border-indigo-600 bg-indigo-50/70 ring-1 ring-indigo-600 dark:border-indigo-500 dark:bg-indigo-950/50 dark:ring-indigo-500'
                    : 'border-slate-200 bg-slate-50/60 hover:border-slate-300 dark:border-slate-800 dark:bg-slate-950/50 dark:hover:border-slate-700'
                }`}
              >
                <div className="mb-3 flex w-full items-center justify-between">
                  <div
                    className={`flex h-9 w-9 items-center justify-center rounded-xl ${
                      active
                        ? 'bg-indigo-600 text-white'
                        : 'bg-white text-slate-600 ring-1 ring-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:ring-slate-700'
                    }`}
                  >
                    <Icon className="h-4 w-4" />
                  </div>
                  {active && (
                    <span className="rounded-full bg-indigo-600 px-2 py-0.5 text-[10px] font-bold uppercase text-white">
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

      {/* Supabase Cloud Sync Section */}
      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs dark:border-slate-800 dark:bg-slate-900 sm:p-6">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-3 dark:border-slate-800">
          <div className="flex items-center gap-2">
            <Cloud className="h-4 w-4 text-indigo-600 dark:text-indigo-400" />
            <h2 className="text-sm font-bold uppercase tracking-wider text-slate-800 dark:text-slate-200">
              Supabase Print Sync
            </h2>
          </div>

          {cloudStatus.checking ? (
            <span className="inline-flex items-center gap-1.5 rounded-full bg-slate-100 px-2.5 py-1 text-xs font-semibold text-slate-600 dark:bg-slate-800 dark:text-slate-300">
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
              Checking...
            </span>
          ) : cloudStatus.ok ? (
            <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-2.5 py-1 text-xs font-semibold text-emerald-700 ring-1 ring-emerald-200 dark:bg-emerald-950/60 dark:text-emerald-300 dark:ring-emerald-900">
              <CheckCircle2 className="h-3.5 w-3.5" />
              Connected ({cloudStatus.count} synced jobs)
            </span>
          ) : cloudStatus.tableMissing ? (
            <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-50 px-2.5 py-1 text-xs font-semibold text-amber-700 ring-1 ring-amber-200 dark:bg-amber-950/60 dark:text-amber-300 dark:ring-amber-900">
              <TriangleAlert className="h-3.5 w-3.5" />
              Migration SQL Required
            </span>
          ) : (
            <span className="inline-flex items-center gap-1.5 rounded-full bg-rose-50 px-2.5 py-1 text-xs font-semibold text-rose-700 ring-1 ring-rose-200 dark:bg-rose-950/60 dark:text-rose-300 dark:ring-rose-900">
              <TriangleAlert className="h-3.5 w-3.5" />
              {isSupabaseConfigured ? 'Connection Issue' : 'Not Configured'}
            </span>
          )}
        </div>

        <div className="space-y-4">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-slate-600 dark:text-slate-400">
                Supabase Project URL
              </label>
              <div className="truncate rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-mono text-slate-700 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-300">
                {supabaseUrl || 'Not configured'}
              </div>
            </div>

            <div>
              <label
                htmlFor="device-name-input"
                className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-slate-600 dark:text-slate-400"
              >
                Shop / PC Device Label
              </label>
              <input
                id="device-name-input"
                type="text"
                value={deviceLabel}
                onChange={(e) => handleSaveDeviceName(e.target.value)}
                placeholder="Main Counter PC"
                className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none focus:ring-1 focus:ring-indigo-500 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={checkCloud}
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 transition hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              Test Connection
            </button>
          </div>

          {cloudStatus.tableMissing && (
            <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 dark:border-amber-900 dark:bg-amber-950/40">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-bold text-amber-900 dark:text-amber-200">
                  Run `supabase/migrations/202612110001_create_print_jobs.sql` in Supabase SQL Editor
                </span>
                <button
                  type="button"
                  onClick={handleCopySql}
                  className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-amber-600 px-2.5 py-1 text-xs font-semibold text-white hover:bg-amber-700"
                >
                  {copiedSql ? (
                    <>
                      <Check className="h-3.5 w-3.5" />
                      Copied SQL
                    </>
                  ) : (
                    <>
                      <Copy className="h-3.5 w-3.5" />
                      Copy Migration SQL
                    </>
                  )}
                </button>
              </div>
              <pre className="mt-2.5 max-h-44 overflow-auto rounded-lg bg-slate-900 p-3 text-[11px] text-slate-200">
                {PRINT_JOBS_MIGRATION_SQL}
              </pre>
            </div>
          )}
        </div>
      </section>
    </div>
  );
}
