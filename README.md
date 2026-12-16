# ANS Screener: Supertrend Saham BEI

Next.js 14 (App Router) + TypeScript + Tailwind + Supabase. Screener saham BEI berbasis Supertrend
(ATR 10, multiplier 1.5, sumber (H+L)/2, ATR = RMA; atur di `src/lib/config.ts`), skor swing 0–100,
grafik candlestick, banner kondisi IHSG, pantauan nilai wajar, manajer portofolio, dan skrip backtest.

> **Dokumen kunci:** [`docs/CORE.md`](docs/CORE.md) (inti yang dikunci + SOP final) · [`MASTERPLAN.md`](MASTERPLAN.md) (rencana perbaikan bertahap dan status) · [`docs/backtest-archive/INDEX.md`](docs/backtest-archive/INDEX.md) (riwayat backtest).

## Setup

1. **Supabase**: buat project → SQL Editor → jalankan **berurutan** file di `supabase/migrations/`:
   `001_init.sql`, `002_metrics.sql`, `003_portfolio_and_flags.sql`, `004_watchlist.sql`, `005_daily_scores.sql`, `006_signal_outcomes.sql`, `008_data_quality.sql`, `009_backtest_runs.sql`, `012_screener_latest_fast.sql`, lalu `010_lock_portfolio.sql`
   (**setelah** kode Fase 2 ter-deploy) dan, opsional tetapi disarankan, `011_rls_market_tables.sql`.
   Cek hasilnya dengan `npm run check:schema` dan `supabase/diagnostics/check_schema.sql`.
2. **Akun admin**: Authentication → Users → *Add user* (centang *Auto Confirm User*).
3. `cp .env.example .env.local`, isi `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY` (anon/publishable key),
   `SUPABASE_SERVICE_ROLE_KEY` (service role/secret key), dan `ADMIN_EMAIL`.
4. `npm install` → `npm run dev` → http://localhost:3000.
5. Buka **/admin/upload**, login, pilih file CSV.

> **Migrasi 003** idempoten: aman dijalankan di database yang sudah memiliki sebagian/seluruhnya. Pada database yang sudah berjalan,
> hak akses `portfolio_positions` tidak diubah. Pada database **baru**, tabel itu dibuat dengan RLS aktif tanpa policy publik, sehingga
> halaman `/portfolio` baru berfungsi penuh setelah Fase 2 MASTERPLAN (penulisan lewat API admin).

## Alur data

- **Backfill awal (sekali):** pilih semua file CSV riwayat sekaligus, **centang "Rebuild riwayat 120 bar"**. Urutan file bebas (upsert berdasarkan `ticker + date`).
- **Harian:** unggah 1 file CSV baru tanpa centang.
- **Pemeriksaan kualitas** (otomatis saat unggah, sebelum data disimpan): tanggal akhir pekan atau hari kerja terlewat, jumlah ticker turun tajam (file tidak lengkap), lonjakan harga > 25% dan pola mirip stock split/rights. Temuan tinggi ditampilkan di jendela rincian (ticker, harga sebelum → sekarang, % perubahan, tautan ke grafik) sebelum kamu memutuskan menyimpan atau membatalkan; perubahan sebesar ≤ 3 fraksi harga (mis. Rp 1 → Rp 2) tidak ditandai. Semua temuan dicatat dan bisa ditinjau di `/admin/health`.
- **Skor tersimpan:** setelah hitung ulang Supertrend, server menghitung skor semua saham pada tanggal terbaru dan menyimpannya di `daily_scores` (hanya yang lolos filter keras, plus penanda Top Pick). Itu dasar riwayat/forward test dan membuat halaman saham tidak lagi menarik seluruh tabel hanya untuk menghitung peringkat. Bisa dihitung ulang dari `/admin/health`.
- **Forward test:** setelah skor tersimpan, server mensimulasikan aturan SOP (identik dengan backtest) untuk setiap Top Pick sejak migrasi 005/006 dan menyimpan hasilnya di `signal_outcomes`; lihat `/forward`. Setiap sinyal dievaluasi sendiri-sendiri (tanpa batas modal/slot).
- **IHSG:** sertakan baris `COMPOSITE` di CSV yang sama. Ticker itu tampil di banner IHSG (bukan di daftar saham) dan dipakai sebagai rezim pasar di backtest. Nama ticker diatur lewat `INDEX_TICKER` di `src/lib/config.ts`.
- Supertrend dihitung dari 400 bar terakhir per ticker agar ATR (RMA) konvergen mendekati TradingView.
- Format CSV: `Ticker, Date/Time, Open, High, Low, Close, Volume(Unit)`.

## Halaman

| Rute | Isi |
|---|---|
| `/` | Screener: banner IHSG, preset, pencarian, filter lanjutan, tabel (desktop) / kartu (mobile), panel pantauan nilai wajar. Pilihan filter tersimpan di browser. |
| `/stock/BBCA.JK` | Candlestick (lightweight-charts), volume, garis Supertrend, penanda BUY/SELL dan pola, harian/mingguan, rincian skor, garis level nilai wajar. |
| `/watchlist` | Pantauan nilai wajar: lima level harga per saham (sangat under … sangat over) dan posisi harga saat ini. Ubah data butuh login admin. |
| `/portfolio` | Portofolio & aksi besok (**wajib login admin**): posisi terbuka, saran aksi, pengaturan modal dan risiko (disimpan di browser). |
| `/admin/upload` | Unggah CSV (admin): pemeriksaan kualitas data sebelum menyimpan, hitung ulang Supertrend, lalu **ringkasan malam** (Top Pick, posisi dekat SL, temuan data). |
| `/lab` | Lab strategi (admin): impor hasil backtest per varian, tabel perbandingan dengan scorecard ketahanan (tanpa 3 transaksi terbaik, konsistensi kuartal, rentang kepercayaan), kurva pertumbuhan modal, peta return per kuartal; tab **Pola** (status hijau/kuning/merah dari expectancy bergulir terhadap rentang backtest, diagnosis per kuartal, hasil per rezim IHSG); tab Forward (hasil per varian dengan selisih berpasangan vs champion). |
| `/performance` | Performa transaksi nyata (admin): hasil posisi yang kamu tutup di Portofolio (win rate, expectancy, PF, rata-rata R, P&L kumulatif) dibanding simulasi sinyal yang sama dan backtest; disiplin eksekusi (selisih harga beli, keluar manual, SL tidak dipasang). |
| `/forward` | Forward test (admin): hasil nyata ke depan dari Top Pick harian dibanding backtest (win rate, expectancy, profit factor, tanpa 3 terbaik, penilaian sesuai/di bawah acuan), daftar sinyal beserta statusnya. |
| `/admin/health` | Kesehatan data (admin): tanggal terakhir, jumlah ticker per tanggal, ticker data lama, temuan kualitas yang belum selesai, dan ekspor cadangan harga (CSV, seluruhnya atau per rentang tanggal, termasuk "sejak cadangan terakhir"). |

## Skor saham (swing 1 minggu – 1 bulan)

Hanya saham **bullish** dengan rata-rata nilai transaksi 20 hari ≥ `MIN_AVG_VALUE` (**Rp 500 juta**) yang diberi skor.
Bobot (total 100) di `src/lib/config.ts`: kedekatan ke garis 18, kualitas tren 28, umur tren 20, kedalaman koreksi 16, volume mengering 18.
Risk/reward, pola candle, dan kekuatan relatif berbobot 0 (tetap dihitung untuk laporan IC backtest).
Penalti struktural (Varian D): di bawah EMA50, return 60 bar ≤ 0, whipsaw (flip Supertrend), dan sideways (ER30 rendah). Rincian di [`docs/CORE.md`](docs/CORE.md).
Bobot dan aturan hasil kalibrasi backtest pada data 2025–2026; lihat catatan keterbatasannya di arsip backtest.

Pola candle bullish (informasi di UI, tidak memengaruhi skor): Hammer, Bullish Engulfing, Piercing Line, Bullish Harami, Morning Star, Three White Soldiers
(pola reversal hanya dihitung bila harga turun sebelumnya).

## SOP trading (ringkas; lengkap di `docs/CORE.md`)

Entry: skor ≥ 86, usia tren 5–40 bar, jarak ke garis Supertrend ≤ 8%, limit beli maks +1,5% dari close. Alokasi 25 slot × 4% (IHSG bearish: 50%).
Exit **SL-7**: hard SL −8% dari harga beli; breakeven +0,5% saat profit ≥ +8%; TP parsial 50% (+12% sehari / +15% total); keluar setelah close < Supertrend 2 hari berturut-turut; time-stop 20 bar bila < +4%.

## Backtest

```bash
# Audit kualitas skor (kuintil, IC, rezim IHSG)
npm run backtest -- ./folder-csv-anda            # memakai tsx; alternatif tanpa tsx: npm run backtest:node -- ./folder-csv-anda
# opsi: --cost 0.004 --split 0.7 --step 1 --horizons 5,10,20 --min-value 500000000 --warmup 100 --out backtest-out --dump

# Simulasi portofolio SOP (default: SL-7, 25 slot × Rp 40 juta)
npm run backtest:sop -- ./folder-csv-anda        # alternatif: npm run backtest:sop:node -- ./folder-csv-anda
# opsi: --sl-mode two_day_flip|eod_hybrid|baseline|... --capital 1000000000 --alloc 40000000 --max-pos 25 --out folder-hasil --dump

# Lab: semua varian pada data yang sama + ekspor untuk halaman /lab
npm run lab -- ./folder-csv-anda                 # semua varian di src/lib/variants.ts (SL-0..SL-7 + challenger C1-C3)
npm run lab -- ./folder-csv-anda --variants sl7_two_day_flip,c1_minprice100 --out lab-out
# lalu unggah lab-out/<varian>/backtest-run.json lewat halaman /lab

# Simulasi portofolio lain (portfolio-sim)
npm run sop -- ./folder-csv-anda
```

Keluaran ada di folder `--out` (default `backtest-out/`, `backtest-sop-out/`; keduanya di-`.gitignore`). Arsip hasil lama: `docs/backtest-archive/`.
Aturan simulasi: sinyal dinilai di close hari t, entry di open t+1, tanpa look-ahead (dijaga `tests/metrics.test.ts`).
Tidak memodelkan ARA/ARB, slippage, atau corporate action. Uji coba tanpa data asli: `node tests/gen-synthetic.mjs ./syn`, lalu jalankan backtest ke `./syn`; data acak itu seharusnya **tidak** menunjukkan keunggulan skor.

## Tes

```bash
npm run verify                # typecheck (aplikasi + tests + scripts) lalu semua tes; sama dengan yang dijalankan CI
npm test                      # semua tests/*.test.ts (golden terakhir); filter: npm test -- scoring csv
npm run typecheck             # tsc untuk aplikasi (tsconfig.json) dan tests/scripts/src/lib (tsconfig.tools.json)
npm run test:golden:update    # hanya bila perubahan inti memang disengaja (lihat docs/CORE.md)
```

`tests/golden.test.ts` mengunci konstanta inti, keluaran Supertrend/skor, dan simulasi SOP pada data sintetis.
Tes baru cukup ditaruh sebagai `tests/<nama>.test.ts` (ditemukan otomatis). Butuh Node ≥ 22.6 (`.nvmrc` = 22).
CI (`.github/workflows/ci.yml`) menjalankan `npm ci`, typecheck, tes, dan `next build` pada setiap push/PR.

## Struktur

```
supabase/migrations/           skema, view screener_latest, RLS, grant
supabase/diagnostics/          check_schema.sql (hanya membaca): kolom wajib, RLS, policy, hak akses
scripts/                       backtest.ts, backtest-sop.ts, portfolio-sim.ts, compare-sl.mjs, check-schema.ts, check-security.ts
src/lib/                       logika murni (supertrend, csv, candles, metrics, scoring, valuation, portfolio-advisor, config, sop, variants ...)
                               sop.ts + variants.ts = satu-satunya sumber aturan entry/exit/alokasi SOP
src/app/api/                   upload, recompute, scores, forward, backtests, watchlist, portfolio, quality (semuanya hanya admin)
src/components/                Screener, MarketBanner, StockChart, ScoreBreakdown, UploadClient, Watchlist, PortfolioManager, ...
tests/                         `npm test`; tests/golden/ = fixture golden
docs/                          CORE.md, backtest-archive/
MASTERPLAN.md                  rencana perbaikan bertahap + PROGRESS
```

## Catatan

- Kolom **Jarak (ATR)** = (harga − garis Supertrend) / ATR. **R:R** = (high 20 hari − harga) / (harga − garis).
- "Sinyal BUY/SELL baru" = Supertrend berbalik pada bar terakhir emiten tersebut.
- Emiten yang tidak ikut file terakhir ditandai data lama dan disembunyikan secara default; tidak diberi skor.
- Keamanan: secret key hanya dipakai di route handler server; penulisan data upload/recompute/watchlist diverifikasi terhadap `ADMIN_EMAIL`.
  Data portofolio bersifat **privat**: dibaca dan ditulis hanya lewat `/api/portfolio` (admin); halaman `/portfolio` meminta login.
  Jalankan `npm run check:security` untuk menguji apa yang bisa dilakukan kunci publik terhadap database-mu.
- Alat bantu analisis teknikal, bukan rekomendasi investasi.
