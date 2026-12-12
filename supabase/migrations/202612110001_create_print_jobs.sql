-- ShopToolsHub Print Activity & Counter Schema
-- Run this migration in your Supabase SQL Editor or via `supabase db push`.

create table if not exists public.print_jobs (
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

create index if not exists idx_print_jobs_printed_at
  on public.print_jobs (printed_at desc);

create index if not exists idx_print_jobs_printer_name
  on public.print_jobs (printer_name);

create index if not exists idx_print_jobs_file_type
  on public.print_jobs (file_type);

create index if not exists idx_print_jobs_source
  on public.print_jobs (source);

-- Daily summary view for reporting per date, printer, and file type
create or replace view public.print_daily_summary as
select
  date_trunc('day', printed_at)::date as print_date,
  printer_name,
  file_type,
  source,
  count(*)::integer as total_jobs,
  coalesce(sum(total_pages), 0)::integer as total_pages
from public.print_jobs
group by 1, 2, 3, 4
order by 1 desc, 6 desc;

-- Enable Row Level Security
alter table public.print_jobs enable row level security;

-- Public shop-counter policies for publishable/anon key access.
-- If you add user authentication later, scope these policies to auth.uid().
drop policy if exists "Allow anon read print_jobs" on public.print_jobs;
create policy "Allow anon read print_jobs"
  on public.print_jobs
  for select
  to anon, authenticated
  using (true);

drop policy if exists "Allow anon insert print_jobs" on public.print_jobs;
create policy "Allow anon insert print_jobs"
  on public.print_jobs
  for insert
  to anon, authenticated
  with check (true);

drop policy if exists "Allow anon update print_jobs" on public.print_jobs;
create policy "Allow anon update print_jobs"
  on public.print_jobs
  for update
  to anon, authenticated
  using (true)
  with check (true);

drop policy if exists "Allow anon delete print_jobs" on public.print_jobs;
create policy "Allow anon delete print_jobs"
  on public.print_jobs
  for delete
  to anon, authenticated
  using (true);
