-- 011 (OPSIONAL, disarankan): aktifkan RLS pada tabel data pasar dan cabut hak tulis anon/authenticated.
-- Sebelumnya (hasil diagnostik): RLS NONAKTIF pada stocks, prices, supertrend_daily, screener_metrics, upload_logs;
-- policy baca yang ada tidak berlaku, dan tidak ada policy baca untuk stocks.
-- Browser hanya MEMBACA tabel-tabel ini; semua penulisan dilakukan server (service_role, melewati RLS).
-- Jalankan SETELAH 010 dan setelah aplikasi diuji. Idempoten. Dapat dibatalkan dengan:
--   alter table public.<tabel> disable row level security;
-- View screener_latest memakai security_invoker, jadi anon harus bisa membaca prices, supertrend_daily, screener_metrics (dijamin di sini).

do $$
declare t text;
begin
  foreach t in array array['stocks', 'prices', 'supertrend_daily', 'screener_metrics'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists "public read %s" on public.%I', t, t);
    execute format('create policy "public read %s" on public.%I for select to anon, authenticated using (true)', t, t);
    execute format('revoke insert, update, delete, truncate, references, trigger on public.%I from anon, authenticated', t);
  end loop;
end $$;

-- watchlist: RLS sudah aktif dengan policy baca; cabut hak tulis (penulisan lewat /api/watchlist)
revoke insert, update, delete, truncate, references, trigger on public.watchlist from anon, authenticated;

-- upload_logs: hanya dipakai server
alter table public.upload_logs enable row level security;
revoke all on public.upload_logs from anon, authenticated;
