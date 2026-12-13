# PATCH Fase 2: mengamankan portofolio (sekaligus perbaikan Windows dari Fase 1)

Paket ini **kumulatif atas patch-fase1** (sudah kamu terapkan). Isinya: perbaikan dua masalah yang kamu temukan di Windows + seluruh Fase 2.

## Temuan dari diagnostikmu
- Tabel `portfolio_positions` punya policy "Allow all portfolio access" untuk publik dan hak INSERT/UPDATE/DELETE untuk `anon` (blok C dan D). Artinya **siapa pun yang membuka situsmu dan mengambil kunci publik dari JavaScript-nya bisa membaca, mengubah, dan menghapus semua posisimu.**
- RLS nonaktif di `stocks`, `prices`, `supertrend_daily`, `screener_metrics`, `upload_logs`; `stocks` tidak punya policy baca (blok B dan C).
- `check:schema` yang melaporkan "kolom kurang" ternyata keliru: penyebab sebenarnya service_role belum punya hak baca pada `portfolio_positions` dan view `screener_latest` (SQL blok A menunjukkan semua kolom ada). Skrip diperbaiki dan 003 diberi `grant` untuk service_role.
- `npm test` gagal di Windows pada `golden.test.ts`: Node menolak `--import C:\...` (harus URL `file://`). Diperbaiki; `test:golden:update` juga tidak lagi memakai sintaks `VAR=1` yang tidak jalan di PowerShell.

## A. Urutan penerapan (PENTING, jangan dibalik)
1. Ekstrak `patch-fase2.zip` ke akar repo (timpa).
2. Jalankan ulang **003** di SQL Editor (sekarang menambahkan `grant` untuk service_role; idempoten).
3. `npm run check:schema` (harus "Skema lengkap"), lalu `npm test` (harus hijau di Windows).
4. **Deploy** kode ke hosting (`git push`), lalu buka `/portfolio` dan login sebagai admin. Pastikan posisi tampil, coba tambah/ubah SL/tutup satu posisi uji, dan buka `/` serta `/stock/BBCA.JK`.
5. **Baru setelah langkah 4 berhasil:** jalankan `supabase/migrations/010_lock_portfolio.sql` di SQL Editor. (Bila dijalankan sebelum deploy, `/portfolio` versi lama berhenti bekerja.)
6. `npm run check:security`. Harapannya semua baris "AMAN" dan "Tidak ada celah kritis". Kirim hasilnya ke aku.
7. (Opsional, disarankan) setelah semuanya normal: jalankan `011_rls_market_tables.sql`, lalu ulangi `check:security` dan buka `/` untuk memastikan data tetap tampil. Pembatalan: `alter table public.<tabel> disable row level security;`.
8. Kirim juga hasil blok E dari `supabase/diagnostics/check_schema.sql` (hak akses semua tabel).

## B. Perubahan perilaku yang kamu akan lihat
- `/portfolio` kini **meminta login** (email dan password admin yang sama dengan `/admin/upload`).
- Penanda posisi (di Screener dan halaman saham) hanya muncul bila kamu **sedang login**. Pengunjung biasa tidak melihatnya.
- `/api/upload` menolak > 5.000 baris per permintaan (aplikasi mengirim 3.000, jadi tidak terasa).

## C. Isi paket
| File | Perubahan |
|---|---|
| `src/app/api/portfolio/route.ts` | **baru**: GET, POST, PATCH (ubah SL / tutup posisi), DELETE, semuanya admin saja |
| `src/lib/portfolio-api.ts` | **baru**: validasi masukan + pemetaan baris DB |
| `src/components/AdminLoginCard.tsx` | **baru**: kartu login |
| `src/components/PortfolioManager.tsx`, `Screener.tsx`, `StockChart.tsx` | tidak lagi menyentuh `portfolio_positions` langsung |
| `src/lib/use-admin.ts` | method GET dan PATCH |
| `src/app/api/upload/route.ts` | batas baris per permintaan |
| `supabase/migrations/003_...sql` | + grant service_role |
| `supabase/migrations/010_lock_portfolio.sql` | **baru**: cabut akses publik portofolio |
| `supabase/migrations/011_rls_market_tables.sql` | **baru (opsional)**: RLS + policy baca + cabut hak tulis tabel pasar |
| `supabase/hardening/quick_lock_writes.sql` | **baru (opsional)**: hanya mencabut hak tulis tabel pasar tanpa mengaktifkan RLS (alternatif ringan untuk 011) |
| `supabase/diagnostics/check_schema.sql` | + blok E |
| `scripts/check-security.ts`, `scripts/env.ts` | **baru**: uji dari sisi penyerang; pembaca `.env.local` bersama |
| `scripts/check-schema.ts` | menampilkan error asli (hak akses vs kolom kurang) |
| `tests/portfolio-api.test.ts` | **baru** |
| `tests/golden.test.ts`, `package.json` | perbaikan Windows; script `check:security` |
| `README.md`, `MASTERPLAN.md` | diperbarui |

## D. Batasan yang jujur
- **UI tidak bisa kujalankan di sini.** Perubahan di `PortfolioManager`, `Screener`, dan `StockChart` hanya kuperiksa sintaksnya dan logikanya lewat kode; kemungkinan kecil ada kesalahan tipe yang baru ketahuan saat `next build`. Jalankan `npm run build` sebelum deploy; bila ada error, kirim pesannya.
- `010`, `011`, dan `check-security.ts` belum diuji terhadap Supabase asli (tidak ada akses jaringan di sini).
- Penanda "posisi dimiliki" untuk pengunjung non-admin sengaja hilang; itu konsekuensi portofolio privat.
