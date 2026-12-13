# PATCH Fase 1: fondasi database dan satu sumber kebenaran aturan SOP

Hasil: skema database sinkron dengan kode, aturan SOP hanya ada di satu tempat, dan skor di aplikasi terbukti sama dengan skor di backtest.
**Dampak ke hasil backtest: nol** (golden 8 mode SL identik dengan sebelum refaktor).

## A. Cara menerapkan
1. Ekstrak `patch-fase1.zip` ke akar repo (timpa file yang ada).
2. **Supabase SQL Editor, sebelum migrasi:** jalankan `supabase/diagnostics/check_schema.sql` blok A sampai D, simpan hasilnya. Simpan juga definisi view lama:
   `select pg_get_viewdef('public.screener_latest'::regclass, true);`
3. Jalankan `supabase/migrations/003_portfolio_and_flags.sql` (idempoten, aman diulang). Akan muncul NOTICE "portfolio_positions sudah ada: struktur dan hak akses tidak diubah".
4. Jalankan lagi blok A (harus kosong). Atau di terminal: `npm run check:schema` (butuh `.env.local` berisi service role key).
5. `npm test` (harus hijau), lalu `git add -A && git commit -m "Fase 1: 003, sop.ts, variants.ts, paritas"`.
6. **Uji manual 3 halaman** (UI tidak bisa kujalankan di sini): `/`, `/stock/BBCA.JK`, `/portfolio`. Yang berubah hanya kode impor di `portfolio-advisor.ts` dan satu baris di `StockChart.tsx`; tampilan seharusnya sama persis.

## B. Yang mungkin kamu lihat berubah (dan itu wajar)
Bila view `screener_latest` di Supabase-mu sebelumnya **belum** memuat kolom `flips60` dan `er30`, skor di layar selama ini tidak memakai penalti whipsaw dan sideways. Setelah 003, skor dan daftar Top Pick di layar sama dengan skor di backtest, jadi sebagian skor bisa bergeser. Bila tidak ada yang berubah, berarti view-mu sudah lengkap.

## C. Isi paket
| File | Perubahan |
|---|---|
| `supabase/migrations/003_portfolio_and_flags.sql` | **baru**: kolom flips60/er30, tabel portfolio_positions (hanya bila belum ada), view dengan kedua kolom |
| `supabase/diagnostics/check_schema.sql` | **baru**: kolom wajib, RLS, policy, hak akses anon (hanya membaca) |
| `scripts/check-schema.ts` | **baru**: cek tabel/kolom dari terminal (`npm run check:schema`) |
| `src/lib/variants.ts` | **baru**: registry 8 varian aturan, champion SL-7 |
| `src/lib/sop.ts` | **baru**: tick BEI, Top Pick, entry, SL awal, evaluasi EOD, TP parsial, `SOP_BENCHMARK_CONFIG` |
| `scripts/backtest-sop.ts` | memakai `sop.ts` dan `variants.ts` (hasil identik) |
| `src/lib/portfolio-advisor.ts` | konfigurasi dan helper tick dihapus; diekspor ulang dari `sop.ts` (impor di komponen tidak berubah) |
| `src/components/StockChart.tsx` | batas beli dan ambang risiko memakai `sop.ts` (sebelumnya angka 1.015 dan -8 tertulis langsung) |
| `tests/sop.test.ts` | **baru**: aturan SOP + paritas skor aplikasi vs backtest |
| `tests/golden.test.ts`, `tests/golden/sop-sim.json` | golden diperluas dari 3 ke 8 mode SL |
| `package.json` | `npm test` memuat `sop.test.ts`; script `check:schema` |
| `docs/CORE.md`, `README.md` | bagian 7 (artefak yang dikunci), 003 sudah ada, struktur |
| `MASTERPLAN.md` | PROGRESS, HANDOFF, centang tugas 1.1 sampai 1.6 |

## D. Yang perlu kamu lakukan
1. Jalankan 003 dan diagnostiknya (langkah A.2 sampai A.4).
2. **Kirim ke aku hasil blok C dan D** dari `check_schema.sql` (daftar policy dan apakah anon boleh INSERT/UPDATE/DELETE ke `portfolio_positions`). Itu bahan untuk Fase 2.

## E. Temuan penting (detail di `docs/CORE.md` bagian 7)
- `portfolio-advisor.ts` ternyata **sudah** memakai aturan SL-7, jadi saran aksi besok untuk posisi terbukamu konsisten dengan backtest.
- Tiga artefak perilaku sengaja **tidak diubah** agar hasil acuan tidak bergeser: limit beli pada close 1000 menjadi 1010 (bukan 1015) karena pembulatan floating-point; breakeven lock di backtest bisa 1 tick lebih rendah daripada saran UI; pembulatan "mundur 1 tick" di backtest berbeda dari aturan BEI di sekitar harga 200/500/2000/5000. Dampaknya akan diukur di Fase 8 (tugas 8.3).
- Sisa tugas 1.3: filter Top Pick di `Screener.tsx` dan `PortfolioManager.tsx` masih ditulis ulang di tempatnya (ambangnya sudah dari konfigurasi pusat). Dipindahkan di Fase 9 (tugas 9.4b) karena butuh uji tampilan.
- Tidak diuji terhadap Supabase asli: `003`, `check-schema.ts`, `check_schema.sql` (tidak ada akses jaringan di sini). Ketiganya ditulis dari skema yang kamu kirim.
