-- Diagnostik skema ANS Screener. Jalankan di Supabase > SQL Editor (hanya membaca, tidak mengubah apa pun).
-- Jalankan tiap bagian terpisah (blok A, B, C, D) dan simpan hasilnya.

-- A. Kolom wajib yang BELUM ada (hasil kosong = lengkap)
with required(t, c) as (values
  ('stocks','ticker'),('stocks','name'),('stocks','is_active'),
  ('prices','ticker'),('prices','date'),('prices','open'),('prices','high'),('prices','low'),('prices','close'),('prices','volume'),
  ('supertrend_daily','ticker'),('supertrend_daily','date'),('supertrend_daily','atr'),('supertrend_daily','lower'),('supertrend_daily','upper'),('supertrend_daily','trend'),('supertrend_daily','signal'),('supertrend_daily','prs'),
  ('upload_logs','filename'),('upload_logs','rows_total'),('upload_logs','rows_ok'),('upload_logs','rows_failed'),('upload_logs','date_min'),('upload_logs','date_max'),
  ('screener_metrics','ticker'),('screener_metrics','date'),('screener_metrics','dist_atr'),('screener_metrics','rr'),('screener_metrics','bars_in_trend'),('screener_metrics','adx'),('screener_metrics','above_ema50'),('screener_metrics','higher_low'),('screener_metrics','retrace'),('screener_metrics','vol_ratio'),('screener_metrics','ret60'),('screener_metrics','avg_value20'),('screener_metrics','atr_pct'),('screener_metrics','pattern'),('screener_metrics','pattern_age'),('screener_metrics','flips60'),('screener_metrics','er30'),
  ('portfolio_positions','id'),('portfolio_positions','ticker'),('portfolio_positions','buy_date'),('portfolio_positions','buy_price'),('portfolio_positions','lots'),('portfolio_positions','sl_installed'),('portfolio_positions','notes'),('portfolio_positions','status'),('portfolio_positions','sell_date'),('portfolio_positions','sell_price'),('portfolio_positions','exit_reason'),
  ('watchlist','ticker'),('watchlist','v_very_under'),('watchlist','v_under'),('watchlist','v_fair'),('watchlist','v_over'),('watchlist','v_very_over'),
  ('screener_latest','ticker'),('screener_latest','close'),('screener_latest','trend'),('screener_latest','line'),('screener_latest','days_since_flip'),('screener_latest','dist_atr'),('screener_latest','bars_in_trend'),('screener_latest','avg_value20'),('screener_latest','flips60'),('screener_latest','er30')
)
select r.t as tabel_atau_view, r.c as kolom, 'KURANG' as status
from required r
left join information_schema.columns ic
  on ic.table_schema = 'public' and ic.table_name = r.t and ic.column_name = r.c
where ic.column_name is null
order by 1, 2;

-- B. RLS aktif per tabel
select c.relname as tabel, c.relrowsecurity as rls_aktif
from pg_class c join pg_namespace n on n.oid = c.relnamespace
where n.nspname = 'public' and c.relkind = 'r'
order by 1;

-- C. Policy yang berlaku (penting untuk Fase 2: siapa boleh menulis portfolio_positions?)
select tablename as tabel, policyname as policy, cmd as perintah, roles, qual as syarat_baca, with_check as syarat_tulis
from pg_policies
where schemaname = 'public'
order by tablename, policyname;

-- D. Hak akses anon/authenticated (anon_boleh_* = true pada portfolio_positions berarti siapa pun dengan kunci publik bisa menulis)
select
  has_table_privilege('anon', 'public.portfolio_positions', 'SELECT') as anon_boleh_select,
  has_table_privilege('anon', 'public.portfolio_positions', 'INSERT') as anon_boleh_insert,
  has_table_privilege('anon', 'public.portfolio_positions', 'UPDATE') as anon_boleh_update,
  has_table_privilege('anon', 'public.portfolio_positions', 'DELETE') as anon_boleh_delete;

-- E. Hak akses per tabel/view untuk anon, authenticated, service_role (baca hasilnya: adakah INSERT/UPDATE/DELETE pada anon?)
select table_name as tabel_atau_view, grantee, string_agg(privilege_type, ', ' order by privilege_type) as hak
from information_schema.role_table_grants
where table_schema = 'public' and grantee in ('anon', 'authenticated', 'service_role')
group by table_name, grantee
order by table_name, grantee;
