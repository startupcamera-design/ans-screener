-- 008: kualitas data harian.
--   - data_quality_flags: temuan anomali yang dicatat saat unggah (lonjakan harga, dugaan split, hari terlewat, ticker hilang).
--     Hanya service_role (lewat /api/quality, admin).
--   - data_daily_stats: jumlah ticker per tanggal (untuk grafik di /admin/health), dapat dibaca publik (tidak sensitif).
-- Idempoten. Jalankan setelah 003.

create table if not exists public.data_quality_flags (
  id          bigint generated always as identity primary key,
  ticker      text null,
  ticker_key  text generated always as (coalesce(ticker, '')) stored,
  date        date not null,
  type        text not null check (type in ('GAP_HARI', 'AKHIR_PEKAN', 'DATA_LAMA', 'LONJAKAN', 'SPLIT_DICURIGAI', 'TICKER_HILANG')),
  severity    text not null check (severity in ('info', 'warn', 'high')),
  message     text not null default '',
  detail      jsonb not null default '{}'::jsonb,
  resolved    boolean not null default false,
  resolved_at timestamptz null,
  created_at  timestamptz not null default now(),
  constraint data_quality_flags_unique unique (ticker_key, date, type)
);

create index if not exists idx_dqf_open on public.data_quality_flags (resolved, date desc);

alter table public.data_quality_flags enable row level security;
revoke all on public.data_quality_flags from anon, authenticated;
grant all on public.data_quality_flags to service_role;
grant usage, select on all sequences in schema public to service_role;

create or replace view public.data_daily_stats
with (security_invoker = true) as
select p.date, count(*)::int as n_tickers
from public.prices p
group by p.date;

revoke all on public.data_daily_stats from anon, authenticated, service_role;
grant select on public.data_daily_stats to anon, authenticated, service_role;
