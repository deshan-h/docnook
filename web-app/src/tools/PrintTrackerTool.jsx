import {
  BarChart3,
  Check,
  Cloud,
  Copy,
  Download,
  FileText,
  Image,
  Laptop,
  Printer,
  RefreshCw,
  Search,
  Trash2,
  TriangleAlert,
  Wifi,
  WifiOff,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { DESKTOP_INSTALLER_URL } from '../config/appLinks';
import { isSupabaseConfigured } from '../lib/supabaseClient';
import {
  clearCloudPrintLogs,
  computePrintStats,
  fetchCloudPrintLogs,
  PRINT_JOBS_MIGRATION_SQL,
  syncLogsToSupabase,
} from '../utils/printSync';

const BRIDGE_BASE_URL = 'http://localhost:9100';
const POLL_INTERVAL_MS = 8000;

function escapeCsvCell(value) {
  const str = String(value ?? '');
  if (/[",\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

function mergeLogs(cloudLogs, bridgeLogs) {
  const byId = new Map();
  for (const entry of cloudLogs) {
    if (entry?.id) byId.set(entry.id, entry);
  }
  for (const entry of bridgeLogs) {
    if (entry?.id) byId.set(entry.id, entry);
  }
  return Array.from(byId.values()).sort(
    (a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime()
  );
}

export default function PrintTrackerTool() {
  const [bridgeOnline, setBridgeOnline] = useState(false);
  const [cloudOk, setCloudOk] = useState(false);
  const [tableMissing, setTableMissing] = useState(false);
  const [loading, setLoading] = useState(true);
  const [logs, setLogs] = useState([]);
  const [stats, setStats] = useState(() => computePrintStats([]));
  const [search, setSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState('all');
  const [sourceFilter, setSourceFilter] = useState('all');
  const [confirmClear, setConfirmClear] = useState(false);
  const [copiedSql, setCopiedSql] = useState(false);

  const loadCombinedLogs = useCallback(async () => {
    let localLogs = [];
    let isBridgeUp = false;

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 2500);
    try {
      const res = await fetch(`${BRIDGE_BASE_URL}/print-logs`, {
        signal: controller.signal,
      });
      if (res.ok) {
        const data = await res.json();
        localLogs = Array.isArray(data?.logs) ? data.logs : [];
        isBridgeUp = true;
      }
    } catch {
      isBridgeUp = false;
    } finally {
      clearTimeout(timeout);
    }

    let cloudLogs = [];
    let cloudSuccess = false;
    let missingTable = false;

    if (isSupabaseConfigured) {
      if (isBridgeUp && localLogs.length > 0) {
        const syncRes = await syncLogsToSupabase(localLogs);
        if (syncRes.tableMissing) {
          missingTable = true;
        }
      }
      const cloudRes = await fetchCloudPrintLogs(1000);
      cloudSuccess = cloudRes.ok;
      missingTable = missingTable || Boolean(cloudRes.tableMissing);
      if (cloudRes.ok) {
        cloudLogs = cloudRes.logs;
      }
    }

    const combined = mergeLogs(cloudLogs, localLogs);
    setBridgeOnline(isBridgeUp);
    setCloudOk(cloudSuccess);
    setTableMissing(missingTable);
    setLogs(combined);
    setStats(computePrintStats(combined));
    setLoading(false);
  }, []);

  useEffect(() => {
    let active = true;
    let eventSource = null;

    async function syncAndLoad() {
      if (!active) return;
      await loadCombinedLogs();
    }

    syncAndLoad();

    if (typeof EventSource !== 'undefined') {
      eventSource = new EventSource(`${BRIDGE_BASE_URL}/print-logs/stream`);
      eventSource.addEventListener('print-logs', async (event) => {
        if (!active) return;
        try {
          const data = JSON.parse(event.data);
          const localLogs = Array.isArray(data?.logs) ? data.logs : [];
          setBridgeOnline(true);
          if (isSupabaseConfigured && localLogs.length > 0) {
            const syncRes = await syncLogsToSupabase(localLogs);
            if (syncRes.tableMissing) {
              setTableMissing(true);
            } else if (syncRes.ok) {
              setCloudOk(true);
            }
          }
          await loadCombinedLogs();
        } catch {
          // ignore malformed event payload
        }
      });
    }

    const timer = setInterval(syncAndLoad, POLL_INTERVAL_MS);

    return () => {
      active = false;
      clearInterval(timer);
      if (eventSource) {
        eventSource.close();
      }
    };
  }, [loadCombinedLogs]);

  const filteredLogs = useMemo(() => {
    const q = search.trim().toLowerCase();
    return logs.filter((entry) => {
      if (typeFilter !== 'all' && entry.fileType !== typeFilter) return false;
      if (sourceFilter !== 'all' && entry.source !== sourceFilter) return false;
      if (!q) return true;
      return (
        entry.fileName?.toLowerCase().includes(q) ||
        entry.printer?.toLowerCase().includes(q)
      );
    });
  }, [logs, search, typeFilter, sourceFilter]);

  const printerBreakdown = useMemo(() => {
    if (!stats?.byPrinter) return [];
    return Object.entries(stats.byPrinter).sort(
      (a, b) => b[1].totalPages - a[1].totalPages
    );
  }, [stats]);

  const handleExportCsv = () => {
    const header = [
      'Timestamp',
      'File Name',
      'Type',
      'Source',
      'Printer',
      'Pages Per Copy',
      'Copies',
      'Total Pages',
      'Scale',
      'Grayscale',
    ];
    const rows = filteredLogs.map((entry) => [
      entry.timestamp,
      entry.fileName,
      entry.fileType,
      entry.source,
      entry.printer,
      entry.printedPagesPerCopy,
      entry.copies,
      entry.totalPages,
      entry.scale,
      entry.monochrome ? 'Yes' : 'No',
    ]);

    const csv = [header, ...rows]
      .map((row) => row.map(escapeCsvCell).join(','))
      .join('\n');

    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `ShopToolsHub-Print-Log-${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const handleClearLogs = async () => {
    if (!confirmClear) {
      setConfirmClear(true);
      return;
    }
    try {
      if (bridgeOnline) {
        await fetch(`${BRIDGE_BASE_URL}/print-logs`, { method: 'DELETE' }).catch(() => {});
      }
      if (cloudOk) {
        await clearCloudPrintLogs();
      }
      setConfirmClear(false);
      await loadCombinedLogs();
    } catch {
      setConfirmClear(false);
    }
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

  return (
    <div className="space-y-6">
      {/* Top Bar */}
      <div className="flex flex-col gap-4 rounded-2xl border border-slate-200 bg-white p-4 shadow-xs dark:border-slate-800 dark:bg-slate-900 sm:flex-row sm:items-center sm:justify-between sm:p-5">
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-50 text-emerald-600 ring-1 ring-emerald-100 dark:bg-emerald-950/60 dark:text-emerald-400 dark:ring-emerald-900">
            <BarChart3 className="h-5 w-5" />
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-lg font-bold tracking-tight text-slate-900 dark:text-white sm:text-xl">
                Print Activity &amp; Counter
              </h1>

              {bridgeOnline ? (
                <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-2.5 py-1 text-xs font-semibold text-emerald-700 ring-1 ring-emerald-200 dark:bg-emerald-950/60 dark:text-emerald-300 dark:ring-emerald-900">
                  <Wifi className="h-3.5 w-3.5" />
                  Bridge Connected
                </span>
              ) : (
                <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-50 px-2.5 py-1 text-xs font-semibold text-amber-700 ring-1 ring-amber-200 dark:bg-amber-950/60 dark:text-amber-300 dark:ring-amber-900">
                  <WifiOff className="h-3.5 w-3.5" />
                  Bridge Offline
                </span>
              )}

              {cloudOk ? (
                <span className="inline-flex items-center gap-1.5 rounded-full bg-indigo-50 px-2.5 py-1 text-xs font-semibold text-indigo-700 ring-1 ring-indigo-200 dark:bg-indigo-950/60 dark:text-indigo-300 dark:ring-indigo-900">
                  <Cloud className="h-3.5 w-3.5" />
                  Supabase Synced
                </span>
              ) : tableMissing ? (
                <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-50 px-2.5 py-1 text-xs font-semibold text-amber-700 ring-1 ring-amber-200 dark:bg-amber-950/60 dark:text-amber-300 dark:ring-amber-900">
                  <TriangleAlert className="h-3.5 w-3.5" />
                  Migration Required
                </span>
              ) : null}
            </div>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
              Live page counts across PDFs and photos, synced automatically to Supabase.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={loadCombinedLogs}
            className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 transition hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Refresh
          </button>
          <button
            type="button"
            disabled={filteredLogs.length === 0}
            onClick={handleExportCsv}
            className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl bg-indigo-600 px-3.5 py-2 text-xs font-semibold text-white transition hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-50"
          >
            <Download className="h-3.5 w-3.5" />
            Export CSV
          </button>
          <button
            type="button"
            disabled={(!bridgeOnline && !cloudOk) || logs.length === 0}
            onClick={handleClearLogs}
            onBlur={() => setConfirmClear(false)}
            className={`inline-flex cursor-pointer items-center gap-1.5 rounded-xl border px-3.5 py-2 text-xs font-semibold transition disabled:cursor-not-allowed disabled:opacity-50 ${
              confirmClear
                ? 'border-rose-600 bg-rose-600 text-white hover:bg-rose-700'
                : 'border-slate-200 bg-white text-slate-600 hover:border-rose-200 hover:bg-rose-50 hover:text-rose-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 dark:hover:border-rose-900 dark:hover:bg-rose-950/60 dark:hover:text-rose-300'
            }`}
          >
            <Trash2 className="h-3.5 w-3.5" />
            {confirmClear ? 'Confirm Clear?' : 'Clear History'}
          </button>
        </div>
      </div>

      {!loading && tableMissing && (
        <div className="rounded-2xl border border-amber-200 bg-amber-50 p-4 dark:border-amber-900 dark:bg-amber-950/40">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <div className="text-xs font-bold text-amber-900 dark:text-amber-200">
                Supabase `print_jobs` table not created yet
              </div>
              <p className="mt-0.5 text-xs text-amber-800 dark:text-amber-300">
                Run <code className="rounded bg-amber-100 px-1 dark:bg-amber-900/60">supabase/migrations/202612110001_create_print_jobs.sql</code> in your Supabase SQL Editor to enable cloud sync.
              </p>
            </div>
            <button
              type="button"
              onClick={handleCopySql}
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-amber-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-amber-700"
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
        </div>
      )}

      {!loading && !bridgeOnline && !cloudOk && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-amber-200 bg-amber-50 p-5 text-sm text-amber-950 dark:border-amber-900 dark:bg-amber-950/40 dark:text-amber-100">
          <div>
            <div className="font-bold text-amber-900 dark:text-amber-200">
              ShopToolsHub Print Studio Desktop App is not running
            </div>
            <p className="mt-1 text-xs leading-relaxed text-amber-800 dark:text-amber-300">
              Install or launch <strong>ShopToolsHub Print Studio</strong> to track live local prints and sync them to Supabase.
            </p>
          </div>
          <a
            href={DESKTOP_INSTALLER_URL}
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1.5 rounded-xl bg-amber-600 px-3.5 py-2 text-xs font-bold text-white hover:bg-amber-700"
          >
            <Download className="h-3.5 w-3.5" />
            Download Desktop App (.exe)
          </a>
        </div>
      )}

      {/* Summary KPI Grid */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <KpiCard
          title="Today's Printed Pages"
          value={stats?.todayPagesPrinted ?? 0}
          subtitle={`${stats?.todayJobs ?? 0} job${stats?.todayJobs === 1 ? '' : 's'} today`}
          icon={Printer}
          accent="bg-indigo-50 text-indigo-600 dark:bg-indigo-950/60 dark:text-indigo-400"
        />
        <KpiCard
          title="All-Time Printed Pages"
          value={stats?.totalPagesPrinted ?? 0}
          subtitle={`${stats?.totalJobs ?? 0} total print job${stats?.totalJobs === 1 ? '' : 's'}`}
          icon={BarChart3}
          accent="bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300"
        />
        <KpiCard
          title="PDF Pages Printed"
          value={stats?.pdfPagesPrinted ?? 0}
          subtitle={`${stats?.pdfJobs ?? 0} PDF job${stats?.pdfJobs === 1 ? '' : 's'}`}
          icon={FileText}
          accent="bg-sky-50 text-sky-600 dark:bg-sky-950/60 dark:text-sky-400"
        />
        <KpiCard
          title="Photos / Images Printed"
          value={stats?.imagePagesPrinted ?? 0}
          subtitle={`${stats?.imageJobs ?? 0} image job${stats?.imageJobs === 1 ? '' : 's'}`}
          icon={Image}
          accent="bg-emerald-50 text-emerald-600 dark:bg-emerald-950/60 dark:text-emerald-400"
        />
      </div>

      {/* Source & Printer Breakdown */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs dark:border-slate-800 dark:bg-slate-900 lg:col-span-4">
          <h2 className="mb-4 text-sm font-bold uppercase tracking-wider text-slate-800 dark:text-slate-200">
            Breakdown by Source &amp; Printer
          </h2>

          <div className="mb-5 grid grid-cols-2 gap-3">
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 dark:border-slate-800 dark:bg-slate-950/60">
              <div className="text-[11px] font-semibold uppercase text-slate-500 dark:text-slate-400">
                Web App
              </div>
              <div className="mt-1 text-xl font-extrabold text-slate-900 dark:text-white">
                {stats?.webAppPagesPrinted ?? 0}
              </div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400">
                {stats?.webAppJobs ?? 0} jobs
              </div>
            </div>
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 dark:border-slate-800 dark:bg-slate-950/60">
              <div className="flex items-center gap-1 text-[11px] font-semibold uppercase text-slate-500 dark:text-slate-400">
                <Laptop className="h-3 w-3" />
                Desktop App
              </div>
              <div className="mt-1 text-xl font-extrabold text-slate-900 dark:text-white">
                {stats?.desktopAppPagesPrinted ?? 0}
              </div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400">
                {stats?.desktopAppJobs ?? 0} jobs
              </div>
            </div>
          </div>

          <div className="space-y-2.5">
            <div className="text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
              Pages by Printer
            </div>
            {printerBreakdown.length === 0 ? (
              <p className="text-xs text-slate-400">No printer activity recorded yet.</p>
            ) : (
              printerBreakdown.map(([printerName, info]) => (
                <div
                  key={printerName}
                  className="flex items-center justify-between rounded-xl border border-slate-100 bg-slate-50 px-3 py-2 text-xs dark:border-slate-800 dark:bg-slate-950/60"
                >
                  <div className="min-w-0 pr-2">
                    <div className="truncate font-semibold text-slate-800 dark:text-slate-200">
                      {printerName}
                    </div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400">
                      {info.jobs} job{info.jobs === 1 ? '' : 's'}
                    </div>
                  </div>
                  <span className="shrink-0 rounded-lg bg-indigo-50 px-2.5 py-1 font-bold text-indigo-700 dark:bg-indigo-950/60 dark:text-indigo-300">
                    {info.totalPages} pg
                  </span>
                </div>
              ))
            )}
          </div>
        </div>

        {/* History Table */}
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs dark:border-slate-800 dark:bg-slate-900 lg:col-span-8">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-sm font-bold uppercase tracking-wider text-slate-800 dark:text-slate-200">
              Print History ({filteredLogs.length})
            </h2>

            <div className="flex flex-wrap items-center gap-2">
              <div className="relative">
                <Search className="pointer-events-none absolute left-2.5 top-2 h-3.5 w-3.5 text-slate-400" />
                <input
                  type="text"
                  placeholder="Search file or printer..."
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  className="rounded-xl border border-slate-200 bg-slate-50 py-1.5 pl-8 pr-3 text-xs text-slate-800 focus:border-indigo-500 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                />
              </div>

              <select
                value={typeFilter}
                onChange={(e) => setTypeFilter(e.target.value)}
                className="rounded-xl border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-medium text-slate-700 focus:border-indigo-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200"
              >
                <option value="all">All Types</option>
                <option value="pdf">PDF Only</option>
                <option value="image">Photos Only</option>
              </select>

              <select
                value={sourceFilter}
                onChange={(e) => setSourceFilter(e.target.value)}
                className="rounded-xl border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-medium text-slate-700 focus:border-indigo-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200"
              >
                <option value="all">All Sources</option>
                <option value="web-app">Web App</option>
                <option value="desktop-app">Desktop App</option>
              </select>
            </div>
          </div>

          <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-800">
            <table className="w-full border-collapse text-left text-xs">
              <thead className="bg-slate-50 text-[11px] uppercase tracking-wider text-slate-500 dark:bg-slate-950 dark:text-slate-400">
                <tr>
                  <th className="px-3.5 py-2.5 font-semibold">Time</th>
                  <th className="px-3.5 py-2.5 font-semibold">Document / Photo</th>
                  <th className="px-3.5 py-2.5 font-semibold">Type</th>
                  <th className="px-3.5 py-2.5 font-semibold">Source</th>
                  <th className="px-3.5 py-2.5 font-semibold">Printer</th>
                  <th className="px-3.5 py-2.5 font-semibold">Pages</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {filteredLogs.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="px-4 py-10 text-center text-slate-400">
                      {bridgeOnline || cloudOk
                        ? 'No matching print jobs recorded yet.'
                        : 'Connect ShopToolsHub Print Studio or Supabase to view print history.'}
                    </td>
                  </tr>
                ) : (
                  filteredLogs.map((entry) => (
                    <tr
                      key={entry.id}
                      className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40"
                    >
                      <td className="whitespace-nowrap px-3.5 py-2.5 text-slate-500 dark:text-slate-400">
                        {new Date(entry.timestamp).toLocaleString()}
                      </td>
                      <td className="max-w-52 truncate px-3.5 py-2.5 font-semibold text-slate-800 dark:text-slate-100">
                        {entry.fileName}
                      </td>
                      <td className="px-3.5 py-2.5">
                        <span
                          className={`inline-flex rounded-full px-2 py-0.5 text-[10px] font-bold uppercase ${
                            entry.fileType === 'image'
                              ? 'bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200 dark:bg-emerald-950/60 dark:text-emerald-300 dark:ring-emerald-900'
                              : 'bg-indigo-50 text-indigo-700 ring-1 ring-indigo-200 dark:bg-indigo-950/60 dark:text-indigo-300 dark:ring-indigo-900'
                          }`}
                        >
                          {entry.fileType}
                        </span>
                      </td>
                      <td className="whitespace-nowrap px-3.5 py-2.5 text-slate-600 dark:text-slate-300">
                        {entry.source === 'web-app' ? 'Web App' : 'Desktop App'}
                      </td>
                      <td className="max-w-44 truncate px-3.5 py-2.5 text-slate-600 dark:text-slate-300">
                        {entry.printer}
                      </td>
                      <td className="whitespace-nowrap px-3.5 py-2.5 font-bold text-slate-900 dark:text-white">
                        {entry.totalPages}{' '}
                        <span className="font-normal text-slate-400">
                          ({entry.printedPagesPerCopy}&times;{entry.copies})
                        </span>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
}

function KpiCard({ title, value, subtitle, icon, accent }) {
  const IconComponent = icon;
  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs dark:border-slate-800 dark:bg-slate-900">
      <div className="flex items-center justify-between">
        <span className="text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
          {title}
        </span>
        <div className={`flex h-9 w-9 items-center justify-center rounded-xl ${accent}`}>
          <IconComponent className="h-4 w-4" />
        </div>
      </div>
      <div className="mt-2 text-3xl font-extrabold tracking-tight text-slate-900 dark:text-white">
        {value}
      </div>
      <div className="mt-1 text-xs text-slate-500 dark:text-slate-400">{subtitle}</div>
    </div>
  );
}
