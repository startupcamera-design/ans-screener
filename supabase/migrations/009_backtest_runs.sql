-- 009: hasil backtest yang diimpor ke halaman /lab (perbandingan varian). Hanya service_role (lewat /api/backtests, admin).
-- Catatan desain: peran varian (CHAMPION/CHALLENGER/ARCHIVE) tinggal di kode (src/lib/variants.ts), bukan di database;
-- promosi challenger = perubahan kode + catatan di docs/CORE.md dan docs/EXPERIMENTS.md (jejak audit di git).
-- Idempoten.

create table if not exists public.backtest_runs (
  id          uuid primary key default gen_random_uuid(),
  variant_id  text not null,
  label       text not null,
  params      jsonb null,
  data_from   date not null,
  data_to     date not null,
  code_hash   text not null,
  capital     numeric(20, 2) not null,
  trades      jsonb not null,
  equity      jsonb not null,
  imported_at timestamptz not null default now(),
  constraint backtest_runs_unique unique (variant_id, data_to, code_hash)
);

create index if not exists idx_backtest_runs_variant on public.backtest_runs (variant_id, imported_at desc);

alter table public.backtest_runs enable row level security;
revoke all on public.backtest_runs from anon, authenticated;
grant all on public.backtest_runs to service_role;
