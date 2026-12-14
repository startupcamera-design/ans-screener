# PATCH Fase 6: forward test

Kumulatif atas patch-fase5b. (Hasil `explain analyze`-mu sudah kucatat: view `screener_latest` 8.381 ms → 125 ms.)

## Apa ini
Mulai sekarang setiap Top Pick harian dicatat dan hasilnya **dihitung ke depan** dengan aturan yang persis sama dengan backtest. Ini cara paling jujur untuk membuktikan screener bekerja di luar data yang dipakai untuk menyetelnya, dan memantau apakah pola berubah (2026 hanya +0,84% di backtest).

- Sinyal = baris `daily_scores` (Fase 5) yang lolos aturan Top Pick (skor ≥ 86, usia tren 5–40, jarak ST ≤ 8%). Tidak ada tabel log terpisah.
- Hasil per sinyal disimpan di `signal_outcomes`: **Menunggu entry** → **Terbuka** → **Selesai** (alasan keluar: Auto-SL, flip bearish 2 hari, time-stop; TP parsial ditandai), atau **Dibatalkan** (gap up di atas +1,5%, dll.).
- Setiap sinyal dievaluasi sendiri-sendiri (tanpa batas modal/slot), bersih dari biaya beli 0,15% + jual 0,25%.
- **Bukti kebenaran:** tes mereproduksi 654 transaksi backtest dari 6 mode stop-loss secara persis (tanggal, lot, alasan keluar, lama pegang, TP parsial, P&L, harga jual rata-rata).

## Yang baru
- Halaman **`/forward`** (admin): ringkasan per periode (30/60/90 hari/semua), win rate, expectancy, profit factor, rata-rata menang/kalah, hasil tanpa 3 transaksi terbaik, dan penilaian terhadap backtest (sesuai / di bawah / jauh di bawah; baru muncul setelah ≥ 30 transaksi selesai), plus tabel sinyal beserta statusnya.
- Proses Malam kini juga memanggil `/api/forward` (langkah "Mengevaluasi hasil sinyal"); gagal tidak menghentikan proses. Tombol **Perbarui hasil** di `/forward` untuk menjalankan manual.
- Tautan "Forward test" di halaman unggah dan `/admin/health`.

## Cara menerapkan
1. Ekstrak `patch-fase6.zip` ke akar repo (timpa).
2. **SQL Editor:** jalankan `supabase/migrations/006_signal_outcomes.sql` (idempoten; butuh tabel `daily_scores` dari 005).
3. `npm run verify`, `npm run build` (bila ada error tipe di `ForwardClient`/`UploadClient`/`HealthClient`, kirim keluarannya), deploy.
4. `npm run check:schema` dan `npm run check:security` (kini memeriksa `signal_outcomes`; harus AMAN).
5. Buka `/forward` → **Perbarui hasil**. Sinyal yang sudah ada di `daily_scores` (sejak kamu menekan "Hitung ulang skor" di Fase 5) akan muncul, kebanyakan "Menunggu entry" karena hari entry-nya belum ada datanya. Mulai dari Proses Malam berikutnya, daftar ini terisi sendiri.

## Cara membaca (penting)
- **Jangan menyimpulkan apa pun sebelum ±60 transaksi selesai** (sekitar 2–3 bulan bursa). Di bawah 30 transaksi halaman hanya menampilkan "Belum cukup data" memang disengaja.
- Perbandingan dengan backtest memakai z-score sederhana: hanya peringatan dini, bukan uji statistik yang ketat.
- Win rate backtest hanya 37%; deret 8–10 kalah berturut-turut adalah hal yang wajar secara statistik untuk sistem seperti ini.
- Ini perbandingan **per transaksi**; kurva ekuitas portofolio (25 slot, alokasi dipangkas saat IHSG bearish) baru ada di Fase 6B (replay portofolio).

## Isi paket
| File | Perubahan |
|---|---|
| `supabase/migrations/006_signal_outcomes.sql` | **baru** (admin saja) |
| `src/lib/forward.ts`, `src/lib/forward-stats.ts` | **baru**: simulator per sinyal dan ringkasan |
| `src/app/api/forward/route.ts` | **baru**: GET daftar, POST evaluasi (admin) |
| `src/app/forward/page.tsx`, `src/components/ForwardClient.tsx` | **baru**: halaman `/forward` |
| `src/components/UploadClient.tsx`, `src/components/HealthClient.tsx` | langkah forward + tautan |
| `scripts/check-schema.ts`, `scripts/check-security.ts` | memeriksa `signal_outcomes` |
| `tests/forward.test.ts` | **baru**: skenario, ringkasan, paritas dengan backtest |
| `README.md`, `MASTERPLAN.md` | diperbarui |

## Batasan yang jujur
- Aku tidak bisa menjalankan migrasi dan API terhadap databasemu; yang terbukti adalah logika simulator (tes) dan sintaks UI. Tipe tiga file UI baru diperiksa oleh `npm run verify` di mesinmu.
- Hari tanpa bar untuk satu saham (mis. suspensi) dianggap tidak ada, sehingga "hari berikutnya" = bar berikutnya yang ada; garis Supertrend di database dibulatkan 4 desimal. Keduanya hanya berpengaruh di kasus tepi.
- Riwayat sinyal mulai dari malam pertama setelah 005; tidak ada backfill (nilainya rendah karena in-sample).
- Hanya varian champion (SL-7) yang dievaluasi sekarang; challenger menyusul di Fase 6B.
