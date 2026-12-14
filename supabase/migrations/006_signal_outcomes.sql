-- 006: hasil forward test per sinyal.
-- Sinyal = baris daily_scores (skor harian tersimpan, migrasi 005). Setiap malam server mensimulasikan aturan SOP
-- (src/lib/forward.ts, identik dengan backtest) untuk sinyal yang lolos aturan entry varian; hasilnya disimpan di sini.
-- Hanya service_role (lewat /api/forward, admin). Idempoten.

create table if not exists public.signal_outcomes (
  ticker         text not null,
  signal_date    date not null,
  score_version  text not null,
  variant_id     text not null,
  rule_version   text not null,
  status         text not null check (status in ('WAITING', 'OPEN', 'DONE', 'SKIPPED')),
  skipped_reason text null,
  entry_date     date null,
  entry_price    numeric(18, 4) null,
  lots           integer null,
  exit_date      date null,
  exit_price     numeric(18, 4) null,
  exit_reason    text null,
  pnl_pct        numeric(9, 4) null,
  partial_tp     boolean not null default false,
  holding_bars   integer not null default 0,
  last_date      date null,
  last_close     numeric(18, 4) null,
  open_pnl_pct   numeric(9, 4) null,
  pending_exit   text null,
  active_sl      numeric(18, 4) null,
  mae            numeric(9, 4) null,
  mfe            numeric(9, 4) null,
  r5             numeric(9, 4) null,
  r10            numeric(9, 4) null,
  r20            numeric(9, 4) null,
  signal_score   smallint not null,
  signal_close   numeric(18, 4) not null,
  evaluated_at   timestamptz not null default now(),
  primary key (ticker, signal_date, score_version, variant_id),
  foreign key (ticker, signal_date, score_version) references public.daily_scores (ticker, date, score_version) on delete cascade
);

create index if not exists idx_signal_outcomes_variant on public.signal_outcomes (variant_id, status, signal_date desc);

alter table public.signal_outcomes enable row level security;
revoke all on public.signal_outcomes from anon, authenticated;
grant all on public.signal_outcomes to service_role;
