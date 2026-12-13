-- 010: kunci tabel portfolio_positions (data pribadi) agar hanya bisa diakses server (service_role) lewat /api/portfolio.
-- Latar belakang (hasil diagnostik Fase 1): policy "Allow all portfolio access" untuk {public} + hak ALL untuk anon,
-- sehingga siapa pun yang memegang kunci publik (tertanam di JavaScript situs) dapat membaca, mengubah, dan menghapus posisi.
--
-- URUTAN PENERAPAN (penting):
--   1) jalankan 003 (memberi hak service_role pada portfolio_positions),
--   2) deploy kode Fase 2 (halaman /portfolio kini memakai /api/portfolio dan wajib login),
--   3) BARU jalankan file ini.
-- Bila dijalankan sebelum langkah 2, halaman /portfolio versi lama berhenti bekerja.
-- Idempoten: aman dijalankan berulang.

drop policy if exists "Allow all portfolio access" on public.portfolio_positions;
alter table public.portfolio_positions enable row level security;
revoke all on public.portfolio_positions from anon, authenticated;
grant all on public.portfolio_positions to service_role;
