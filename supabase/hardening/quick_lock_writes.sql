-- OPSIONAL dan AMAN (sabuk pengaman): mencabut hak TULIS anon/authenticated pada tabel data pasar.
-- Dasar: browser hanya MEMBACA stocks, prices, supertrend_daily, screener_metrics, watchlist, screener_latest.
-- Semua penulisan data pasar dilakukan route handler server (service_role). upload_logs hanya dipakai server.
-- TIDAK menyentuh portfolio_positions (diamankan di Fase 2 karena /portfolio masih menulis dari browser).
-- Dapat dijalankan berulang. Tidak mengubah apa yang bisa dibaca aplikasi.
revoke insert, update, delete, truncate, references, trigger
  on public.stocks, public.prices, public.supertrend_daily, public.screener_metrics, public.watchlist
  from anon, authenticated;
revoke all on public.upload_logs from anon, authenticated;
