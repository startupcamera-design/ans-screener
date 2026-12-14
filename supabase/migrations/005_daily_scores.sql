-- 005: skor harian tersimpan (dihitung server setelah unggah, lewat /api/scores).
-- Hanya baris yang LOLOS filter keras (bullish + likuid) pada tanggal data terbaru; rincian komponen skor tidak disimpan
-- (bisa dihitung ulang dari metrik dengan scoreMetrics, dijaga tests/sop.test.ts dan tests/scores.test.ts).
-- Riwayat dimulai dari malam pertama setelah migrasi ini (screener_metrics hanya menyimpan hari terbaru).
-- Dasar untuk log sinyal dan forward test (Fase 6). Idempoten.

create table if not exists public.daily_scores (
  ticker        text not null references public.stocks (ticker) on delete cascade,
  date          date not null,
  score_version text not null,
  total         smallint not null,
  raw_total     smallint not null,
  penalty_mult  numeric(6, 4) not null,
  rs            numeric(7, 5) null,
  top_pick      boolean not null default false,
  sl_risk_pct   numeric(9, 4) null,
  bars_in_trend integer null,
  close         numeric(18, 4) not null,
  st_line       numeric(18, 4) null,
  avg_value20   numeric(22, 2) null,
  ihsg_trend    smallint null,
  created_at    timestamptz not null default now(),
  primary key (ticker, date, score_version)
);

create index if not exists idx_daily_scores_date on public.daily_scores (score_version, date desc, total desc);

alter table public.daily_scores enable row level security;
drop policy if exists "public read daily_scores" on public.daily_scores;
create policy "public read daily_scores" on public.daily_scores for select to anon, authenticated using (true);
revoke insert, update, delete, truncate, references, trigger on public.daily_scores from anon, authenticated;
grant select on public.daily_scores to anon, authenticated;
grant all on public.daily_scores to service_role;
