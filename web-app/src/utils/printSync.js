import { isSupabaseConfigured, supabase } from '../lib/supabaseClient';

const DEVICE_NAME_KEY = 'shoptoolshub-device-name';

export const PRINT_JOBS_MIGRATION_SQL = `create table if not exists public.print_jobs (
  id uuid primary key,
  printed_at timestamptz not null,
  file_name text not null,
  file_type text not null check (file_type in ('pdf', 'image')),
  source text not null check (source in ('web-app', 'desktop-app')),
  printer_name text not null,
  doc_pages integer not null default 1 check (doc_pages >= 1),
  printed_pages_per_copy integer not null default 1 check (printed_pages_per_copy >= 1),
  copies integer not null default 1 check (copies >= 1),
  total_pages integer not null default 1 check (total_pages >= 1),
  scale text not null default 'noscale',
  monochrome boolean not null default false,
  device_name text not null default 'Shop PC',
  created_at timestamptz not null default now()
);

create index if not exists idx_print_jobs_printed_at on public.print_jobs (printed_at desc);
create index if not exists idx_print_jobs_printer_name on public.print_jobs (printer_name);
create index if not exists idx_print_jobs_file_type on public.print_jobs (file_type);
create index if not exists idx_print_jobs_source on public.print_jobs (source);

alter table public.print_jobs enable row level security;

drop policy if exists "Allow anon read print_jobs" on public.print_jobs;
create policy "Allow anon read print_jobs" on public.print_jobs for select to anon, authenticated using (true);

drop policy if exists "Allow anon insert print_jobs" on public.print_jobs;
create policy "Allow anon insert print_jobs" on public.print_jobs for insert to anon, authenticated with check (true);

drop policy if exists "Allow anon update print_jobs" on public.print_jobs;
create policy "Allow anon update print_jobs" on public.print_jobs for update to anon, authenticated using (true) with check (true);

drop policy if exists "Allow anon delete print_jobs" on public.print_jobs;
create policy "Allow anon delete print_jobs" on public.print_jobs for delete to anon, authenticated using (true);`;

export function getDeviceName() {
  try {
    return localStorage.getItem(DEVICE_NAME_KEY) || 'Main Counter PC';
  } catch {
    return 'Main Counter PC';
  }
}

export function setDeviceName(name) {
  try {
    localStorage.setItem(DEVICE_NAME_KEY, name.trim() || 'Main Counter PC');
  } catch {
    // ignore storage errors
  }
}

export function isTableMissingError(error) {
  if (!error) return false;
  return (
    error.code === 'PGRST205' ||
    error.code === '42P01' ||
    /print_jobs/i.test(error.message || '') && /could not find|does not exist/i.test(error.message || '')
  );
}

export function mapBridgeLogToDbRow(entry, deviceName = getDeviceName()) {
  return {
    id: entry.id,
    printed_at: entry.timestamp,
    file_name: entry.fileName || 'Untitled Document',
    file_type: entry.fileType === 'image' ? 'image' : 'pdf',
    source: entry.source === 'web-app' ? 'web-app' : 'desktop-app',
    printer_name: entry.printer || 'Default Printer',
    doc_pages: Math.max(1, Number(entry.docPages) || 1),
    printed_pages_per_copy: Math.max(1, Number(entry.printedPagesPerCopy) || 1),
    copies: Math.max(1, Number(entry.copies) || 1),
    total_pages: Math.max(1, Number(entry.totalPages) || 1),
    scale: String(entry.scale || 'noscale'),
    monochrome: Boolean(entry.monochrome),
    device_name: deviceName || 'Main Counter PC',
  };
}

export function mapDbRowToUiLog(row) {
  return {
    id: row.id,
    timestamp: row.printed_at,
    fileName: row.file_name,
    fileType: row.file_type,
    source: row.source,
    printer: row.printer_name,
    docPages: row.doc_pages,
    printedPagesPerCopy: row.printed_pages_per_copy,
    copies: row.copies,
    totalPages: row.total_pages,
    scale: row.scale,
    monochrome: row.monochrome,
    deviceName: row.device_name,
  };
}

export function computePrintStats(logs) {
  const todayKey = new Date().toISOString().slice(0, 10);

  const stats = {
    totalJobs: logs.length,
    totalPagesPrinted: 0,
    todayJobs: 0,
    todayPagesPrinted: 0,
    pdfJobs: 0,
    pdfPagesPrinted: 0,
    imageJobs: 0,
    imagePagesPrinted: 0,
    webAppJobs: 0,
    webAppPagesPrinted: 0,
    desktopAppJobs: 0,
    desktopAppPagesPrinted: 0,
    byPrinter: {},
  };

  for (const entry of logs) {
    const pages = Number(entry.totalPages) || 0;
    stats.totalPagesPrinted += pages;

    if (typeof entry.timestamp === 'string' && entry.timestamp.slice(0, 10) === todayKey) {
      stats.todayJobs += 1;
      stats.todayPagesPrinted += pages;
    }

    if (entry.fileType === 'image') {
      stats.imageJobs += 1;
      stats.imagePagesPrinted += pages;
    } else {
      stats.pdfJobs += 1;
      stats.pdfPagesPrinted += pages;
    }

    if (entry.source === 'web-app') {
      stats.webAppJobs += 1;
      stats.webAppPagesPrinted += pages;
    } else {
      stats.desktopAppJobs += 1;
      stats.desktopAppPagesPrinted += pages;
    }

    const printerName = entry.printer || 'Default Printer';
    if (!stats.byPrinter[printerName]) {
      stats.byPrinter[printerName] = { jobs: 0, totalPages: 0 };
    }
    stats.byPrinter[printerName].jobs += 1;
    stats.byPrinter[printerName].totalPages += pages;
  }

  return stats;
}

export async function syncLogsToSupabase(logs, deviceName = getDeviceName()) {
  if (!isSupabaseConfigured || !supabase) {
    return { ok: false, synced: 0, tableMissing: false, error: 'Supabase not configured' };
  }

  if (!Array.isArray(logs) || logs.length === 0) {
    return { ok: true, synced: 0, tableMissing: false };
  }

  const rows = logs.map((entry) => mapBridgeLogToDbRow(entry, deviceName));
  const { error } = await supabase
    .from('print_jobs')
    .upsert(rows, { onConflict: 'id' });

  if (error) {
    return {
      ok: false,
      synced: 0,
      tableMissing: isTableMissingError(error),
      error: error.message,
    };
  }

  return { ok: true, synced: rows.length, tableMissing: false };
}

export async function fetchCloudPrintLogs(limit = 1000) {
  if (!isSupabaseConfigured || !supabase) {
    return {
      ok: false,
      logs: [],
      stats: computePrintStats([]),
      tableMissing: false,
      error: 'Supabase not configured',
    };
  }

  const { data, error } = await supabase
    .from('print_jobs')
    .select('*')
    .order('printed_at', { ascending: false })
    .limit(limit);

  if (error) {
    return {
      ok: false,
      logs: [],
      stats: computePrintStats([]),
      tableMissing: isTableMissingError(error),
      error: error.message,
    };
  }

  const logs = (data || []).map(mapDbRowToUiLog);
  return {
    ok: true,
    logs,
    stats: computePrintStats(logs),
    tableMissing: false,
  };
}

export async function clearCloudPrintLogs() {
  if (!isSupabaseConfigured || !supabase) {
    return { ok: false, error: 'Supabase not configured' };
  }

  const { error } = await supabase
    .from('print_jobs')
    .delete()
    .neq('id', '00000000-0000-0000-0000-000000000000');

  if (error) {
    return { ok: false, tableMissing: isTableMissingError(error), error: error.message };
  }

  return { ok: true };
}
