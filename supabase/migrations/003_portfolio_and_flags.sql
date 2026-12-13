-- 003: portofolio, flag whipsaw/sideways, dan view screener_latest yang memuat keduanya.
-- Direkonstruksi pada Fase 1 dari skema produksi (tabel portfolio_positions & screener_metrics).
-- IDEMPOTEN: aman dijalankan di database yang sudah memilikinya sebagian atau seluruhnya.
-- Jalankan setelah 001 dan 002, sebelum 004. Disarankan: simpan dulu definisi view lama:
--   select pg_get_viewdef('public.screener_latest'::regclass, true);

-- 1) screener_metrics: flag whipsaw (flips60) dan efficiency ratio (er30)
alter table public.screener_metrics add column if not exists flips60 integer;
alter table public.screener_metrics add column if not exists er30 numeric;

-- 2) portfolio_positions
--    Pengaman: RLS/policy/grant HANYA diatur bila tabel ini baru dibuat di sini.
--    Pada database yang sudah berjalan, hak akses yang ada TIDAK diubah (diperketat di Fase 2 MASTERPLAN).
--    Pada database baru: RLS aktif tanpa policy untuk anon/authenticated (hanya service role).
--    Konsekuensinya halaman /portfolio belum bisa membaca/menulis sampai Fase 2 (API admin) selesai.
do $$
begin
  if to_regclass('public.portfolio_positions') is null then
    create table public.portfolio_positions (
      id            uuid not null default gen_random_uuid(),
      ticker        text not null,
      buy_date      date not null,
      buy_price     numeric(18, 4) not null,
      lots          integer not null,
      sl_installed  numeric(18, 4) null,
      notes         text null,
      status        text not null default 'OPEN',
      sell_date     date null,
      sell_price    numeric(18, 4) null,
      created_at    timestamptz not null default now(),
      exit_reason   text null,
      constraint portfolio_positions_pkey primary key (id),
      constraint portfolio_positions_ticker_fkey foreign key (ticker) references public.stocks (ticker) on delete cascade,
      constraint portfolio_positions_lots_check check (lots > 0),
      constraint portfolio_positions_status_check check (status = any (array['OPEN'::text, 'CLOSED'::text]))
    );
    alter table public.portfolio_positions enable row level security;
    grant all on public.portfolio_positions to service_role;
    raise notice 'portfolio_positions dibuat (RLS aktif, tanpa policy publik).';
  else
    raise notice 'portfolio_positions sudah ada: struktur dan hak akses tidak diubah.';
  end if;
end $$;

create index if not exists idx_portfolio_status on public.portfolio_positions using btree (status, buy_date desc);

-- 3) View screener_latest: sama dengan 002 + kolom flips60 dan er30 di AKHIR.
--    DROP + CREATE (bukan "create or replace") agar aman bila view produksi sudah berbeda urutan kolomnya.
drop view if exists public.screener_latest;

create view public.screener_latest
with (security_invoker = true) as
with ranked as (
  select s.ticker, s.date, s.trend, s.signal, s.lower, s.upper, s.prs, s.atr,
         p.close, p.volume,
         lag(p.close) over (partition by s.ticker order by s.date) as prev_close,
         row_number() over (partition by s.ticker order by s.date desc) as rn
  from supertrend_daily s
  join prices p on p.ticker = s.ticker and p.date = s.date
),
last_flip as (
  select ticker, max(date) as flip_date
  from supertrend_daily
  where signal is not null
  group by ticker
)
select r.ticker,
       r.date,
       r.close,
       r.volume,
       round((r.close - r.prev_close) / nullif(r.prev_close, 0) * 100, 2) as change_pct,
       r.trend,
       r.signal,
       case when r.trend = 1 then r.lower else r.upper end as line,
       r.prs,
       r.atr,
       (r.date - f.flip_date) as days_since_flip,
       m.dist_atr, m.rr, m.bars_in_trend, m.adx, m.above_ema50, m.higher_low,
       m.retrace, m.vol_ratio, m.ret60, m.avg_value20, m.atr_pct, m.pattern, m.pattern_age,
       m.flips60, m.er30
from ranked r
left join last_flip f on f.ticker = r.ticker
left join screener_metrics m on m.ticker = r.ticker and m.date = r.date
where r.rn = 1;

-- Cabut hak bawaan yang tidak bermakna untuk view (REFERENCES/TRIGGER/TRUNCATE), sisakan SELECT saja.
revoke all on public.screener_latest from anon, authenticated, service_role;
grant select on public.screener_latest to anon, authenticated;

-- 4) Hak untuk service_role (kunci server). service_role melewati RLS tetapi tetap butuh GRANT.
--    Dibutuhkan oleh API admin (Fase 2: /api/portfolio) dan skrip scripts/check-schema.ts.
--    Tidak mengubah akses anon/authenticated.
grant all on public.portfolio_positions to service_role;
grant select on public.screener_latest to service_role;
