# PATCH Fase 5: skor tersimpan di server

Kumulatif atas patch-fase4b. Soal "valuation OK" yang hilang: **sudah jelas, bukan masalah tes.** Keluaran proses anak dengan `stdio: inherit` hilang di konsol Windows; runner baru menangkap keluarannya dan mencetaknya sendiri, jadi sekarang tampil.

## Yang berubah
1. **Skor harian dihitung di server dan disimpan** (tabel `daily_scores`) setiap selesai unggah. Isinya: saham yang lolos filter keras (bullish + likuid) pada tanggal data terbaru, skor sebelum/sesudah penalti, peringkat kekuatan relatif, penanda **Top Pick**, jarak ke garis Supertrend, dll. Riwayatnya mulai terkumpul sejak malam pertama setelah patch ini dan menjadi dasar log sinyal serta forward test (Fase 6).
2. **Halaman saham (`/stock/XXXX`) lebih ringan:** sebelumnya menarik seluruh `screener_latest` (±1.100 baris) hanya untuk menghitung peringkat satu saham; sekarang cukup beberapa baris kecil. Bila `daily_scores` masih kosong, otomatis memakai cara lama (tidak ada yang rusak sebelum malam pertama).
3. **Ringkasan malam** memakai hasil penghitungan server dan hanya menarik kolom ringan (ticker, tanggal, close).
4. **`/admin/health`:** kartu "Skor tersimpan" (tanggal terakhir, jumlah saham, jumlah Top Pick) dan tombol **Hitung ulang skor** (tanpa perlu mengunggah data).
5. Sengaja **tidak diubah:** `Screener` dan `PortfolioManager` tetap menghitung skor di browser. Keduanya memang butuh metrik semua baris untuk filter; menghitung skornya hanya milidetik. Konsistensi dijaga tes paritas (skor tersimpan = skor yang dihitung UI).

## Cara menerapkan
1. Ekstrak `patch-fase5.zip` ke akar repo (timpa).
2. **Supabase SQL Editor:** jalankan `supabase/migrations/005_daily_scores.sql` (idempoten).
3. `npm run verify`, `npm run build` (bila ada error tipe di `StockChart`, `UploadClient`, atau `HealthClient`, kirim keluarannya), lalu deploy.
4. `npm run check:schema` (kini juga memeriksa `daily_scores`, `data_quality_flags`, `data_daily_stats`) dan `npm run check:security`.
5. Isi skor pertama: buka `/admin/health` → **Hitung ulang skor** (atau lakukan Proses Malam seperti biasa). Kartu "Skor tersimpan" harus menampilkan tanggal terakhir dan jumlah saham. Cek di SQL Editor:
   `select date, count(*) as saham, count(*) filter (where top_pick) as top_pick from daily_scores group by 1 order by 1 desc limit 5;`
   Jumlah `top_pick` harus sama dengan jumlah Top Pick di ringkasan malam / halaman Portofolio (Skenario A).
6. **Ukur (tugas 5.5):** DevTools → Network, buka satu halaman saham (mis. `/stock/BBCA.JK`), saring "screener_latest". Sebelum: ada permintaan yang menarik ±1.100 baris (kolom `ticker,date,ret60,trend`). Sesudah: hanya permintaan satu baris. Kirim ukuran/waktunya bila mau kucatat.

## Isi paket
| File | Perubahan |
|---|---|
| `supabase/migrations/005_daily_scores.sql` | **baru** |
| `src/lib/scores.ts` | **baru**: `computeDailyScores` |
| `src/app/api/scores/route.ts` | **baru**: hitung + simpan skor (admin) |
| `src/lib/pipeline.ts` | `topPicksFromRows` memakai `computeDailyScores` |
| `src/components/UploadClient.tsx` | langkah "Menghitung dan menyimpan skor" + ringkasan dari hasilnya |
| `src/components/StockChart.tsx` | peringkat RS dari `daily_scores` (fallback cara lama) |
| `src/components/HealthClient.tsx` | kartu skor tersimpan + tombol hitung ulang |
| `scripts/check-schema.ts`, `scripts/check-security.ts` | memeriksa tabel baru |
| `tests/scores.test.ts` | **baru** |
| `README.md`, `MASTERPLAN.md` | diperbarui |

## Batasan yang jujur
- `daily_scores` tidak punya riwayat sebelum malam pertama (tabel `screener_metrics` hanya menyimpan hari terbaru). Riwayat historis untuk forward test akan dibangun dari skrip backtest di Fase 6 (diberi tanda `backfilled`).
- Tiga file UI belum kuperiksa tipenya di sandbox; `npm run verify` yang memastikan.
- Belum diuji terhadap Supabase asli (tidak ada akses jaringan di sini).
