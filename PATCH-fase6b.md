# PATCH Fase 6B-A: perbaikan grafik saham + Lab strategi

Kumulatif atas patch-fase6.

## 1. Perbaikan grafik saham yang kosong saat pertama dibuka
**Penyebab yang paling mungkin:** efek yang membuat grafik bergantung pada referensi kontainer, sedangkan kontainer baru dirender setelah data selesai dimuat. Bila efek sempat berjalan sebelum kontainer terpasang dan dependensinya tidak berubah lagi, grafik tidak pernah dibuat; klik tab (harian/mingguan/Supertrend/volume/pola) mengubah dependensi sehingga grafik dibuat ulang dan muncul. Itu persis gejalamu.
**Perbaikan:** kontainer disimpan sebagai *state* dan ikut menjadi dependensi efek, sehingga grafik dibuat tepat saat kontainer ada; rentang tampilan diterapkan sekali lagi setelah tata letak selesai.
**Catatan jujur:** aku belum bisa mereproduksinya di browser; ini diagnosis dari kode. Tolong konfirmasi setelah deploy: buka beberapa halaman saham (muat ulang tiap kali) dan lihat apakah grafik langsung muncul. Bila masih kosong, kirim galat merah di Console (F12).

## 2. Lab strategi (6B-A)
Halaman **`/lab`** (admin) untuk membandingkan aturan secara jujur, bukan "pilih return atau win rate tertinggi".
- **Tab Backtest:** tabel perbandingan semua varian (transaksi, win rate, expectancy dengan **rentang kepercayaan 95%**, profit factor, expectancy **tanpa 3 transaksi terbaik**, CAGR, drawdown, jumlah kuartal positif) dan **scorecard** 5 kriteria lulus/gagal (klik baris). Penanda "≈ champion" berarti selisihnya belum bisa dibedakan dari kebetulan. Di bawahnya: kurva pertumbuhan modal bertumpuk dan **peta return per kuartal** (supaya terlihat apakah keunggulan konsisten atau hanya di satu periode, mis. 2025 vs 2026).
- **Tab Forward (per varian):** champion + 3 challenger dievaluasi dari sinyal yang sama setiap malam; ada **selisih berpasangan vs champion**.
- **Bukti kebenaran:** statistik di Lab dicocokkan dengan laporan backtest pada data uji: CAGR, drawdown, win rate, profit factor, rata-rata menang/kalah, dan expectancy **identik**.
- **Challenger awal** (hanya satu hal berbeda dari SL-7, maksimal 4 agar peluang "pemenang kebetulan" kecil): **C1** harga minimal Rp 100 (saring saham gocap), **C2** alokasi 100% juga saat IHSG bearish, **C3** usia tren 3–60 bar. C4 (filter breadth) ditunda. Catatan eksperimen ada di `docs/EXPERIMENTS.md`.

## Cara menerapkan
1. Ekstrak `patch-fase6b.zip` ke akar repo (timpa).
2. **SQL Editor:** jalankan `supabase/migrations/009_backtest_runs.sql` (idempoten). (Migrasi 006 dari Fase 6 juga harus sudah dijalankan.)
3. `npm run verify`, `npm run build` (kirim keluarannya bila ada error tipe di `LabClient`/`StockChart`), deploy.
4. `npm run check:schema` dan `npm run check:security` (kini memeriksa `backtest_runs`).
5. **Jalankan backtest semua varian di komputermu** (tergantung data, bisa beberapa menit per varian; ada 11 varian):
   `npm run lab -- C:\path\ke\folder-csv`
   (pilih sebagian: `npm run lab -- C:\path\ke\folder-csv --variants sl7_two_day_flip,c1_minprice100,c2_flatalloc,c3_wideage`). Hasilnya di `lab-out\<varian>\backtest-run.json`.
6. Buka `/lab` → **Impor hasil backtest** → pilih semua berkas `backtest-run.json` sekaligus.
7. Kirim ke aku ringkasan tabel perbandingan (atau tangkapan layar) dan hasil scorecard SL-7 dan challenger.

## Yang berubah di kode
| File | Perubahan |
|---|---|
| `src/components/StockChart.tsx` | kontainer grafik sebagai state; rentang tampilan setelah tata letak |
| `supabase/migrations/009_backtest_runs.sql` | **baru** (admin saja) |
| `src/lib/lab.ts` | **baru**: metrik run, bootstrap, scorecard, validasi impor |
| `src/lib/variants.ts` | parameter `entry.minPrice` + challenger C1–C3 |
| `src/lib/sop.ts` | `isTopPick` mendukung `close` + `entry.minPrice` |
| `scripts/backtest-sop.ts` | opsi `--variant`; baris "Harga ≥" di laporan bila aktif (hasil champion tidak berubah, golden identik) |
| `scripts/run-lab.ts`, `scripts/lab-export.ts` | **baru**: `npm run lab` |
| `src/app/api/backtests/route.ts` | **baru** (admin) |
| `src/app/api/forward/route.ts` | mengevaluasi champion + challenger; GET `variant=all` |
| `src/lib/forward-stats.ts` | `pairedDiff` |
| `src/app/lab/page.tsx`, `src/components/LabClient.tsx` | **baru**: halaman `/lab` |
| `ForwardClient`, `UploadClient` | tautan ke Lab |
| `scripts/check-schema.ts`, `scripts/check-security.ts` | memeriksa `backtest_runs` |
| `tests/lab.test.ts` | **baru**; `forward.test.ts`, `sop.test.ts` diperluas |
| `docs/EXPERIMENTS.md` | **baru**: catatan eksperimen dan hitungan percobaan |
| `package.json`, `README.md`, `MASTERPLAN.md` | script `lab`, dokumentasi |

## Cara membaca hasilnya (penting)
- Semua varian diuji pada **data yang sama** dan sebagian parameter dipilih dari data itu juga (in-sample). Scorecard membantu, tetapi bukan bukti. Bukti sebenarnya ada di tab Forward setelah ±60 sinyal berpasangan.
- Selisih kecil antar varian (CAGR 2–3 poin, expectancy ±0,3) hampir pasti **di dalam kebisingan**; perhatikan penanda "≈ champion".
- **C2** tidak mengubah hasil per transaksi (hanya ukuran posisi), jadi efeknya hanya terlihat di backtest portofolio (tab Backtest), bukan di tab Forward.
- **Uji dataran** (varian tetangga) belum otomatis; kriteria ke-6 di scorecard masih manual.

## Batasan yang jujur
- UI `/lab` dan perbaikan grafik belum bisa kujalankan di browser; tipe diperiksa `npm run verify` di mesinmu.
- Migrasi 009 dan API belum diuji ke Supabase asli.
- 6B-B (tab Pola: pemantau perubahan pola, replay portofolio) menyusul setelah ada data riil di Lab.
