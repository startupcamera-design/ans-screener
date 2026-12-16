# MASTERPLAN ANS Screener

Dokumen kontrol untuk perbaikan bertahap. Simpan di akar repo (`MASTERPLAN.md`). Setiap sesi kerja hanya mengerjakan **satu fase** (atau sebagian fase), lalu mencatat hasilnya di bagian **PROGRESS** di bawah. Dengan begitu sesi mana pun yang terputus (token habis, chat baru) bisa dilanjutkan tanpa kehilangan arah.

Tanggal dibuat: 12 Des 2026 · Status: Fase 0, 1, dan 2 selesai di kode (tinggal tindakan pengguna, lihat PROGRESS), lanjut Fase 3.

---

## 0. Cara memakai dokumen ini

**Prinsip kerja**
1. Satu sesi = satu fase (atau beberapa tugas kecil dari satu fase). Jangan loncat fase.
2. Setiap tugas punya ID (mis. `1.3`) dan kriteria selesai. Tugas selesai = dicentang di PROGRESS.
3. Hasil tiap sesi dikirim sebagai **paket patch**: hanya file baru/berubah + `PATCH-faseN.md` berisi langkah penerapan (sama seperti pola `PATCH.md` yang sudah kamu pakai).
4. Setiap sesi ditutup dengan: (a) `npm test` hijau, (b) PROGRESS diperbarui, (c) catatan **HANDOFF** 3–5 baris: apa yang sudah jadi, apa yang belum, file apa yang disentuh.
5. Kalau token hampir habis di tengah tugas: selesaikan tugas yang sedang dikerjakan sampai titik aman (kode kompilasi, tes lulus), tulis HANDOFF, berhenti. Jangan meninggalkan file setengah jadi.

**Template pembuka sesi baru** (tempel ke chat, lampirkan zip repo terbaru)
```
Lanjutkan MASTERPLAN.md ANS Screener. Baca dulu MASTERPLAN.md (bagian 0, 1, 2, PROGRESS)
dan docs/CORE.md. Kerjakan Fase <N>, mulai dari tugas pertama yang belum dicentang.
Jangan mengubah hal yang tercantum di "Inti yang dikunci". Akhiri dengan paket patch,
PATCH-fase<N>.md, dan update PROGRESS + HANDOFF.
```

**Aturan agar semua fase nyambung**
- **Pengguna memakai Windows (PowerShell).** Semua skrip dan tes harus lintas-platform: jangan memakai sintaks variabel lingkungan POSIX (`VAR=1 perintah`) di `package.json`, gunakan flag; `node --import` harus diberi URL `file://` (`pathToFileURL`), bukan path `C:\...`; tampilkan stderr subproses saat gagal.
- Semua nama tabel, kolom, dan fungsi yang dipakai lintas fase sudah ditetapkan di **bagian 2 (Kontrak)**. Jangan ganti nama tanpa mencatatnya di PROGRESS.
- Aturan Top Pick/SOP hanya boleh ada di **satu tempat** (`src/lib/sop.ts`, dibuat di Fase 1). Aplikasi, backtest, dan log sinyal semuanya mengimpor dari situ.
- Setiap perubahan skor/aturan membawa **versi** (`SCORE_VERSION`, `RULE_VERSION`) supaya hasil lama tetap bisa dibandingkan.

---

## 1. Inti yang dikunci (tidak boleh berubah tanpa melewati Gerbang Adopsi Fase 8)

Ini yang kamu minta dipertahankan. Detail lengkapnya disalin ke `docs/CORE.md` di Fase 0.

| Komponen | Nilai saat ini |
|---|---|
| Supertrend | ATR 10, multiplier 1.5, sumber hl2, ATR = RMA (Wilder) |
| Jendela hitung | 400 bar terakhir per ticker |
| Filter keras skor | tren bullish dan rata-rata nilai transaksi 20 hari ≥ Rp 500 juta |
| Bobot | proximity 18, trendQuality 28, trendAge 20, pullback 16, volume 18; rr/candle/relStrength = 0 (tetap dihitung untuk laporan IC) |
| Penalti struktural | Varian D (di bawah EMA50 ×0,88; ret60 ≤ 0 ×0,92; flips60 ≥ 4 → ×0,93/0,85/0,75; ER30 < 0,18 non-base ×0,90) |
| Top Pick (entry SOP) | skor ≥ 86, tren bullish, usia tren 5–40 bar, jarak ke garis Supertrend ≤ 8%, limit beli maks +1,5% dari close kemarin (batal bila gap up melewatinya) |
| Alokasi | Skenario A: 25 slot, 4% modal per slot (Rp 40 juta pada modal Rp 1 miliar); IHSG bullish 100%, IHSG bearish 50% |
| Exit SOP | **SL-7 (`two_day_flip`)**, rincian di 1.1 |
| Biaya | beli 0,15% + jual 0,25% |
| Format CSV harian | `Ticker, Date/Time, Open, High, Low, Close, Volume(Unit)`, baris `COMPOSITE` untuk IHSG |

### 1.1 SOP final: Skenario A + SL-7 (`two_day_flip`)

> Catatan penting: dugaan awal "eod_hybrid" ternyata **bukan** aturan yang kamu tulis. `eod_hybrid` (SL-3) mengunci breakeven di +10% dan keluar begitu close di bawah Supertrend (tanpa konfirmasi). Aturanmu (breakeven +8%, konfirmasi 2 hari) = **SL-7 `two_day_flip`**, yang di backtest juga paling baik. Default `--sl-mode` di `backtest-sop.ts` masih `eod_hybrid` dan harus diganti (tugas 0.1).

| Komponen | Parameter | Eksekusi |
|---|---|---|
| Syarat entry | skor ≥ 86, bullish, usia 5–40 bar, jarak ST ≤ 8% | hanya tren yang sudah terkonfirmasi (bukan sinyal baru 1–4 bar) |
| Anti-FOMO | limit beli maks +1,5% dari close | gap up di atas batas = order batal |
| Alokasi | 25 slot × 4%; IHSG bearish dipangkas 50% | *(lihat catatan di Fase 8, kandidat f)* |
| Proteksi awal | hard auto-SL −8,0% dari **harga beli**, dibulatkan ke fraksi BEI | dipasang begitu order match; tidak digeser tiap malam selama profit < +8% |
| Breakeven lock | floating profit ≥ +8,0% | SL naik ke harga beli +0,5% |
| TP parsial | lonjakan ≥ +12% sehari atau ≥ +15% total | jual 50% lot, SL sisa lot = 1 tick di bawah low 3 hari (bila lebih tinggi dari SL aktif) |
| Sinyal keluar utama | close < Supertrend **2 hari berturut-turut** | hari ke-1 ditahan bila rugi masih > −5%; jual penuh besok pagi pada hari ke-2 (atau langsung di hari ke-1 bila rugi ≤ −5%) |
| Time-stop | usia pegang ≥ 20 hari bursa dan profit < +4% | keluar untuk membebaskan slot |

Dua angka "8%" berbeda artinya: **jarak ST ≤ 8%** adalah filter entry (dihitung dari garis Supertrend), sedangkan **SL −8%** adalah stop keras dari harga beli. Keduanya harus tetap terpisah di `sop.ts`.

**Hasil acuan (backtest 13 Jun 2025 – 23 Nov 2026, modal Rp 1 miliar)**

| Metrik | SL-7 `two_day_flip` | SL-3 `eod_hybrid` | Skenario A baseline (SL-0) |
|---|---:|---:|---:|
| Modal akhir | Rp 1,393 miliar (+39,3%) | Rp 1,355 miliar | Rp 1,339 miliar (+33,9%) |
| CAGR | +25,9% | +23,6% | +22,5% |
| Max drawdown | −7,9% | −7,2% | −6,1% |
| Transaksi / win rate | 420 / 37,4% | 433 / 37,9% | 522 / 33,7% |
| Profit factor / expectancy | 1,81 / +3,00% | 1,70 / +2,77% | 1,63 / +2,04% |
| Rata-rata menang / kalah | +17,5% / −5,7% | +16,7% | +15,5% / −4,8% |

Dua hal yang wajib diingat saat membaca angka ini:
1. **Hampir semua keuntungan datang dari 2025:** +38,1% pada Jun–Des 2025, sedangkan 2026 (11 bulan, 223 transaksi) hanya **+0,84%**. Jadi sulit memastikan keunggulan ini masih berlaku sekarang; inilah alasan forward test (Fase 6) dan laporan per kuartal (Fase 8) diprioritaskan.
2. **Hasil bertumpu pada pemenang besar:** 51% transaksi keluar lewat BEARISH_FLIP dengan rata-rata +8,96%, sementara 40% kena SL dengan rata-rata −4,1%. Satu transaksi terbaik (SRAJ +130%) sangat berpengaruh. Kerugian terbesar −13,05% (ASPR, 1 hari) menunjukkan stop bisa tembus saat gap.

**Perlindungan teknis:** di Fase 0 dibuat *golden fixture* (keluaran skor, Supertrend, dan Top Pick untuk data referensi). Tes golden akan gagal kalau ada perubahan tak sengaja pada inti.

---

## 2. Kontrak antar-fase (skema yang akan dibangun)

Semua migrasi berurutan, idempoten (`if not exists`), dan memberi `grant` sesuai pola 001–004.

### 2.1 Tabel dan view

| Migrasi | Isi | Dibuat di |
|---|---|---|
| `003_portfolio_and_flags.sql` | rekonstruksi: `portfolio_positions`, kolom `flips60`, `er30` di `screener_metrics`, view `screener_latest` diperbarui | Fase 1 |
| `005_daily_scores.sql` | `daily_scores` (baca publik, tulis service_role) | Fase 5 |
| `012_screener_latest_fast.sql` | view `screener_latest` versi cepat (LATERAL), indeks parsial `idx_st_signal`; kolom identik, terbukti setara sebelum diganti | Fase 5b |
| `006_signal_outcomes.sql` | `signal_outcomes` (hasil simulasi per sinyal; admin saja). `signal_log` dihapus dari rencana: `daily_scores` sudah menjadi log sinyal | Fase 6 |
| `007_trade_journal.sql` | *(dibatalkan; Fase 7 tanpa migrasi)* | Fase 7 |
| `008_data_quality.sql` | `data_quality_flags` (tipe: GAP_HARI, AKHIR_PEKAN, DATA_LAMA, LONJAKAN, SPLIT_DICURIGAI, TICKER_HILANG), view `data_daily_stats`. `upload_logs` dan `ticker_meta` tidak diubah | Fase 4 |
| `009_backtest_runs.sql` | `backtest_runs` (admin saja). `strategy_variants` dihapus dari rencana: peran varian tinggal di kode (`variants.ts`), promosi = perubahan kode + catatan, jejak audit di git | Fase 6B |
| `010_lock_portfolio.sql` | cabut akses publik `portfolio_positions` (hanya service_role) | Fase 2 |
| `011_rls_market_tables.sql` | RLS + policy baca + cabut hak tulis pada tabel pasar (opsional) | Fase 2 |

> Nomor migrasi mengikuti urutan *file*, bukan urutan fase. Fase 4 membuat `008` lebih awal dari `005`; itu tidak masalah karena tiap file mandiri.

**`daily_scores`** (PK: `ticker, date, score_version`). Hanya baris eligible pada tanggal terbaru.
`total smallint, raw_total smallint, penalty_mult numeric, rs numeric null, top_pick bool (lolos aturan champion), sl_risk_pct numeric null, bars_in_trend int, close numeric, st_line numeric null, avg_value20 numeric, ihsg_trend smallint null`. (`eligible`, `parts`, `penalties` dihapus dari rencana awal.)

**`signal_outcomes`** (PK: `ticker, signal_date, score_version, variant_id`; FK ke `daily_scores`, cascade). Satu baris per sinyal per varian yang lolos aturan entry varian itu.
`rule_version, status (WAITING|OPEN|DONE|SKIPPED), skipped_reason (GAP_UP|NO_TRADE|SL_AT_ENTRY|LOTS), entry_date, entry_price, lots, exit_date, exit_price (rata-rata, termasuk TP parsial), exit_reason (AUTO_SL_INTRADAY|BEARISH_FLIP|TIME_STOP), pnl_pct (bersih biaya), partial_tp, holding_bars, last_date, last_close, open_pnl_pct, pending_exit, active_sl, mae, mfe, r5, r10, r20, signal_score, signal_close, evaluated_at`. DONE dan SKIPPED final (tidak dihitung ulang); WAITING dan OPEN dievaluasi ulang tiap malam.

**`backtest_runs`** (PK: `id uuid`; unik: `variant_id, data_to, code_hash`)
`variant_id text, label text, run_at timestamptz, data_from date, data_to date, n_files int, n_tickers int, summary jsonb, yearly jsonb, quarterly jsonb, exit_breakdown jsonb, equity jsonb, trades jsonb, source text (CLI|IMPORT), code_hash text`

**`portfolio_positions`** (tambahan di Fase 7)
`signal_id uuid null, planned_entry numeric, planned_sl numeric, planned_qty int, actual_exit numeric null, exit_reason text null, fees_rp numeric, r_multiple numeric, note text`

**`data_quality_flags`**
`id, ticker, date, type text (GAP_BARIS|LONJAKAN|DATA_HILANG|SPLIT_DICURIGAI|TICKER_HILANG), detail jsonb, resolved bool, created_at`

### 2.2 Modul kode

| Modul | Isi | Dibuat di |
|---|---|---|
| `src/lib/sop.ts` | konstanta SOP, `isTopPick()`, `buildEntryPlan()`, `SCORE_VERSION`, `RULE_VERSION` | Fase 1 |
| `src/lib/pipeline.ts` | langkah pemrosesan malam (murni, dapat diuji) | Fase 4 |
| `src/lib/quality.ts` | pendeteksi anomali data | Fase 4 |
| `src/lib/forward.ts` | `simulateTrade` (simulasi satu sinyal, aturan identik backtest), `outcomeRow` | Fase 6 |
| `src/lib/forward-stats.ts` | `summarizeOutcomes`, `compareToBacktest`, `BACKTEST_REF` | Fase 6 |
| `src/lib/journal.ts` | hitung R-multiple, slippage, ringkasan performa | Fase 7 |
| `src/lib/variants.ts` | registry varian aturan (parameter deklaratif entry/exit/alokasi); satu-satunya sumber untuk backtest, forward test, dan aplikasi | Fase 1 |
| `src/lib/stats.ts` | *(belum dibuat)* helper walk-forward; bootstrap dan metrik tanpa outlier sudah ada di `lab.ts` | Fase 8 |
| `src/lib/lab.ts` | metrik run backtest (identik dengan laporan), bootstrap CI, scorecard ketahanan, validasi impor | Fase 6B |

### 2.3 Halaman dan API

| Rute | Fungsi | Fase |
|---|---|---|
| `/admin/upload` | diperluas menjadi alur **Proses Malam** satu klik | 4 |
| `/admin/health` | kesehatan data | 4 |
| `/forward` | hasil forward test sinyal harian (admin) | 6 |
| `/api/forward` | GET daftar hasil; POST evaluasi sinyal yang belum final (admin, idempoten) | 6 |
| `/performance` | performa transaksi nyata vs backtest | 7 |
| `/api/quality` | GET temuan, POST simpan temuan (idempoten), PATCH tandai selesai; admin saja | 4 |
| `/api/scores` | POST: hitung dan simpan skor tanggal terbaru ke `daily_scores` (admin, idempoten) | 5 |
| `/api/pipeline` | *(ditunda ke Fase 6)* langkah pasca-unggah berpotongan (snapshot sinyal, evaluasi hasil) | 6 |
| `/api/portfolio` | GET (daftar, filter `status`/`ticker`), POST (tambah), PATCH (ubah SL / tutup posisi), DELETE; admin saja | 2 |
| `/lab` | perbandingan backtest dan forward test antar varian, pemantau perubahan pola | 6B |
| `/api/backtests` | GET/POST/DELETE hasil backtest yang diimpor (admin); impor dilakukan di halaman `/lab` | 6B |

---

## 3. Fase-fase

Estimasi ukuran: **S** ≈ setengah sesi, **M** ≈ satu sesi, **L** ≈ satu sesi penuh yang padat (boleh dibelah).

### FASE 0 — Pembekuan & peta (S)
Tujuan: mengunci apa yang sudah benar sebelum menyentuh apa pun.

- [x] **0.1** *(SELESAI dan TERVERIFIKASI 12 Des 2026: backtest dijalankan ulang pada CSV riil, hasil identik dengan angka acuan: Rp 1.392.933.294, 420 transaksi, win rate 37,38%, PF 1,81, max DD −7,90%)* Buat `docs/CORE.md` dari bagian 1 dan 1.1 (SOP final = Skenario A + SL-7 `two_day_flip`, angka acuan sudah tercantum). Ganti default `--sl-mode` di `scripts/backtest-sop.ts` dari `eod_hybrid` menjadi `two_day_flip`, lalu **jalankan ulang** backtest dengan default baru dan pastikan hasilnya sama dengan tabel acuan (modal akhir Rp 1.392.933.294, 420 transaksi). Selisih berarti ada perubahan data/kode sejak laporan dibuat; catat penyebabnya.
- [x] **0.2** Buat golden fixture: jalankan Supertrend + `computeMetrics` + `scoreMetrics` pada `tests/ref.json` dan data sintetis; simpan keluaran ke `tests/golden/*.json`. Tambah `tests/golden.test.ts`. Tambahkan juga golden untuk **simulasi SOP SL-7** pada data sintetis kecil (daftar transaksi dan modal akhir), supaya aturan exit tidak berubah diam-diam saat kode dipindah ke fungsi bersama di Fase 6.
- [x] **0.3** Bersihkan dokumen: hapus penanda konflik `<<<<<<<` di README, samakan README dengan `config.ts` (Rp 500 juta, bobot terbaru, ATR 1.5), samakan `.env.example` dengan nama variabel yang dipakai kode.
- [x] **0.4** Terapkan sisa `PATCH.md` (script `sop`, tes valuation di `npm test`), tambah link `/portfolio` di navigasi.
- [x] **0.5** Pindahkan folder hasil backtest (`backtest-*`) ke `docs/backtest-archive/` dan masukkan ke `.gitignore` untuk output baru. Tambahkan `docs/backtest-archive/INDEX.md`: tabel ringkas "setelan → hasil → kesimpulan" supaya riwayat eksperimen tidak hilang.
- [ ] **0.6** *(menunggu kamu: perintah ada di PATCH-fase0.md)* Buat git tag `baseline-v0` (atau salin zip) sebagai titik kembali.

Selesai bila: README konsisten, golden test ada dan lulus, dokumen CORE terisi.

### FASE 1 — Fondasi database & satu sumber kebenaran (M)
Tujuan: skor di aplikasi = skor di backtest.

- [x] **1.1** *(SELESAI: `supabase/migrations/003_portfolio_and_flags.sql` dari skema produksi; tinggal kamu jalankan)* Tulis `003_portfolio_and_flags.sql` dari kode yang ada (kolom `portfolio_positions` dibaca dari `PortfolioManager.tsx`). **Cek dulu skema Supabase-mu yang sebenarnya** (hasil `\d portfolio_positions` atau Table Editor), lalu samakan agar migrasi tidak bentrok dengan tabel yang sudah ada.
- [x] **1.2** *(SELESAI: ada di 003; view di-drop dan dibuat ulang)* Perbarui view `screener_latest` agar memuat `flips60` dan `er30`.
- [x] **1.3** *(SELESAI dengan satu sisa: `Screener.tsx` dan `PortfolioManager.tsx` masih menulis ulang filter Top Pick sendiri, walau nilai ambangnya sudah dari `SOP_BENCHMARK_CONFIG` yang kini diturunkan dari champion. Pemindahan ke `isTopPick()` ditunda ke tugas 9.4b karena perlu uji tampilan di browser. `portfolio-advisor.ts` TERNYATA sudah memakai aturan SL-7.)* Buat `src/lib/sop.ts`: pindahkan aturan Top Pick, rencana entry, dan **seluruh aturan exit SL-7** (hard SL −8%, breakeven +8% → +0,5%, TP parsial, konfirmasi 2 hari, time-stop) dari `backtest-sop.ts`, `PortfolioManager`/`portfolio-advisor`, dan `Screener.tsx` ke sini. Semua pemakai mengimpor dari modul ini. **Periksa juga** apakah `portfolio-advisor.ts` (saran aksi besok untuk posisi terbuka) sudah memakai aturan SL-7; kalau masih memakai aturan lama (mis. trailing ke garis Supertrend atau breakeven +10%), samakan.
- [x] **1.4** *(SELESAI: `tests/sop.test.ts`, 250 titik, skor persis sama 100%, Top Pick identik)* Tes paritas: dari data referensi, skor via `computeMetrics → scoreMetrics` harus sama dengan skor via `metricsFromDb` (round trip lewat bentuk baris DB, termasuk pembulatan `rn()` di recompute).
- [x] **1.5** *(SELESAI: `scripts/check-schema.ts` + `supabase/diagnostics/check_schema.sql`; skrip TS belum diuji ke Supabase asli, hanya parser env dan typecheck)* Skrip `scripts/check-schema.ts`: memeriksa tabel/kolom/view yang dibutuhkan ada di Supabase, memberi pesan jelas bila ada yang kurang.
- [x] **1.6** *(SELESAI: 8 varian SL-0..SL-7, champion SL-7)* Buat `src/lib/variants.ts`: daftar varian aturan secara deklaratif, mis. `{ id, label, role, entry:{ minScore, maxStDistPct, ageMin, ageMax, maxGapUpPct }, exit:{ mode, hardSlPct, beTriggerPct, beLockPct, flipConfirmDays, tpDailyPct, tpTotalPct, timeStopBars, timeStopMinPct }, alloc:{ slots, bearishFactor } }`. Petakan SL-0 sampai SL-7 yang sudah ada (SL-7 = `CHAMPION`, lainnya `ARCHIVE`). `sop.ts` memakai varian CHAMPION; tidak boleh ada konstanta aturan di luar file ini.

Selesai bila: tes paritas lulus; `check-schema` hijau; tidak ada aturan Top Pick yang terduplikasi.

### FASE 2 — Keamanan (S–M)
Temuan diagnostik: `portfolio_positions` memiliki policy "Allow all portfolio access" untuk `{public}` dan hak ALL untuk `anon` (siapa pun dengan kunci publik bisa membaca, mengubah, menghapus); RLS nonaktif pada stocks, prices, supertrend_daily, screener_metrics, upload_logs; tidak ada policy baca untuk stocks.

- [x] **2.0** Hasil `check_schema.sql` blok A–D sudah diterima (lihat temuan di atas). Blok E (hak akses semua tabel) menunggu.
- [x] **2.1** `/api/portfolio` GET/POST/PATCH/DELETE (`requireAdmin`), validasi di `src/lib/portfolio-api.ts` (diuji di `tests/portfolio-api.test.ts`).
- [x] **2.2** `PortfolioManager`, `Screener`, dan `StockChart` tidak lagi mengakses `portfolio_positions` langsung; semuanya lewat `/api/portfolio` (`useAdmin().call`).
- [x] **2.3** `supabase/migrations/010_lock_portfolio.sql` (cabut policy dan hak anon; portofolio hanya-admin) dan `011_rls_market_tables.sql` (opsional: RLS + policy baca + cabut hak tulis pada tabel pasar). **Urutan: 003 → deploy kode → 010 → (opsional) 011.**
- [x] **2.4** `/portfolio` menampilkan kartu login (`AdminLoginCard`) bila belum masuk; Screener dan StockChart hanya menampilkan penanda posisi untuk admin yang login.
- [x] **2.5** `/api/upload` menolak > 5.000 baris per request (klien mengirim 3.000).
- [x] **2.6** *(TERVERIFIKASI 12 Des 2026 oleh pengguna: `check:security` semua AMAN, tidak ada celah kritis; blok E menunjukkan anon hanya SELECT pada tabel pasar dan tanpa hak apa pun pada `portfolio_positions` dan `upload_logs`. Tersisa: uji manual login `/portfolio` di situs hidup dan `npm run build`.)* Uji penolakan: jalankan `npm run check:security` setelah 010 (dan 011).

Selesai bila: tidak ada tulis-data langsung dari browser (terpenuhi di kode) dan `check:security` melaporkan "Tidak ada celah kritis" setelah 010 dijalankan.

### FASE 3 — Tes, tipe, dan CI (S–M)
- [x] **3.1** `tests/scoring.test.ts` (baru): bobot, batas 0–100, monotonisitas kedekatan, penalti Varian D satu per satu dan gabungan, kelayakan, persentil; tidak mengunci angka persis (itu tugas golden). Skor "ideal" di `metrics.test.ts` diketik sebagai `Metrics`.
- [x] **3.2** `tests/csv.test.ts` (baru: ticker termasuk `COMPOSITE`→indeks, tanggal, baris, header BOM, dedupe), `tests/sop.test.ts` (Fase 1), `tests/portfolio-api.test.ts` (Fase 2). `valuation.test.ts` dipertahankan (36 pernyataan); fraksi BEI di `valuation.ts` kini memakai `sop.ts` (sebelumnya salinan ketiga).
- [ ] **3.3** *(sebagian)* `tsc` penuh sudah ada: `npm run typecheck` memeriksa aplikasi dan juga `tests/`, `scripts/`, `src/lib/` lewat `tsconfig.tools.json` (selama ini tidak pernah diperiksa; menemukan 2 kesalahan tipe nyata, sudah dibetulkan). **Belum:** ESLint (butuh `npm i -D eslint@8 eslint-config-next@14` di mesinmu karena mengubah `package-lock.json`) dan pengurangan `any` di `lib/`.
- [x] **3.4** `.github/workflows/ci.yml`: `npm ci`, typecheck, tes, `next build` (env palsu). *Belum pernah dijalankan di GitHub; periksa tab Actions setelah push.*
- [x] **3.5** `npm run verify` = typecheck + tes. `npm test` kini memakai `tests/run-all.mjs` (menemukan tes otomatis, lintas-platform, tanpa peringatan Node).

Selesai bila: `npm run verify` hijau lokal dan di CI. *Menunggu: kamu menjalankan `npm run verify` dan melihat hasil Actions.*

### FASE 4 — Proses Malam & kesehatan data (L)
Karena data hanya dari CSV harian, di sinilah kualitas diamankan. Tujuan: satu klik setelah unggah, tanpa lupa langkah.

- [x] **4.1** `supabase/migrations/008_data_quality.sql` (`data_quality_flags`, view `data_daily_stats`) + `src/lib/quality.ts` + `tests/quality.test.ts`. Deteksi: akhir pekan, hari kerja terlewat (`GAP_HARI`), data ≤ tanggal terakhir (`DATA_LAMA`), jumlah ticker turun > 15% (`TICKER_HILANG`), lonjakan harga > 25% (`LONJAKAN`) dan pola mirip split/rights (`SPLIT_DICURIGAI`). **Belum:** deteksi saham "beku" (harga identik beruntun) karena butuh riwayat; dipindah ke 8.3.
- [~] **4.2** `src/lib/pipeline.ts` (+ tes): `topPicksFromRows`, `positionsNearSl`, `summarizeNight`. **`/api/pipeline` belum dibuat:** langkah server (skor tersimpan, snapshot sinyal, evaluasi hasil) baru ada di Fase 5/6, jadi urutan unggah → hitung ulang → ringkasan dijalankan dari `UploadClient`. Rute server dibuat bila langkah-langkah itu butuh dipecah per potongan.
- [x] **4.3** `UploadClient`: baca semua file → periksa kualitas (bandingkan dengan database) → konfirmasi bila ada temuan tinggi → simpan → hitung ulang → simpan temuan → ringkasan malam. Semua langkah idempoten (unggah ulang aman). *(Fase 4b: rincian temuan tinggi kini tampil di modal, bukan `window.confirm`.)* **Belum:** tombol "ulangi dari langkah gagal" (unggah ulang file yang sama sudah cukup).
- [x] **4.4** `/admin/health` (`HealthClient`): kartu ringkas, grafik jumlah ticker 40 hari, daftar temuan dengan "Tandai selesai", ticker data lama.
- [x] **4.5** Hari terlewat terdeteksi saat unggah. Hitungan umur tren/sinyal sudah berbasis jumlah bar (`barsInTrend`), bukan tanggal kalender; satu-satunya yang memakai selisih kalender adalah kolom tampilan `days_since_flip`.
- [x] **4.6** Ekspor cadangan di `/admin/health` (format sama dengan unggahan, bisa dipakai memulihkan). *(Fase 4b: pilihan rentang tanggal, preset 30 hari/90 hari/1 tahun, "sejak cadangan terakhir", perkiraan jumlah baris.)*

Selesai bila: unggah satu CSV → ringkasan malam muncul; ticker anomali muncul di daftar; tes untuk `quality.ts`. *Menunggu: migrasi 008 dijalankan dan uji unggah oleh pengguna.*

### FASE 5 — Skor di server & performa (M)
Catatan desain: menghitung skor di browser murah (milidetik); biayanya ada pada MENARIK data. `Screener` dan `PortfolioManager` memang butuh metrik semua baris untuk filter, jadi tetap menghitung skor sendiri (kode yang sama, paritas dijaga tes). Keuntungan nyata ada di (a) riwayat skor tersimpan dan (b) halaman saham, yang tadinya menarik seluruh `screener_latest` (±1.100 baris) hanya demi satu peringkat.

- [x] **5.1** `supabase/migrations/005_daily_scores.sql`: hanya baris yang lolos filter keras (bullish + likuid) pada tanggal terbaru; tanpa kolom `parts` (rincian komponen dihitung ulang dari metrik, bukan disimpan, supaya tabel kecil). Baca publik, tulis hanya service_role.
- [x] **5.2** `src/lib/scores.ts` (`computeDailyScores`) + `/api/scores` (admin; upsert per 500, membersihkan baris basi untuk tanggal yang sama; idempoten). Dipanggil `UploadClient` setelah hitung ulang Supertrend, dan lewat tombol "Hitung ulang skor" di `/admin/health`. `pipeline.topPicksFromRows` kini memakai fungsi yang sama.
- [x] **5.3** `StockChart` memakai `daily_scores` (peringkat RS + tanggal terbaru) dan 1 baris rezim IHSG, bukan menarik seluruh `screener_latest`; **jatuh kembali ke cara lama** bila `daily_scores` kosong (sebelum Proses Malam pertama). Ringkasan malam memakai hasil `/api/scores`. *`Screener` dan `PortfolioManager` sengaja tidak diubah (lihat catatan desain).*
- [x] **5.4** `tests/scores.test.ts`: paritas skor tersimpan = `metricsFromDb → scoreMetrics` dengan persentil RS (46 saham lolos dari 101, 3 Top Pick pada data uji), filter (stale, indeks, tidak likuid), bentuk nilai kolom, Top Pick identik dengan ringkasan malam, deterministik.
- [x] **5b** *(TERUKUR 14 Des 2026 oleh pengguna: `explain analyze select * from screener_latest` turun dari **8.381 ms menjadi 125 ms** (±67×). Rencana lama: WindowAgg atas 146.146 baris `supertrend_daily`; rencana baru: 1.115 pencarian indeks. Batas anon ± 3 detik, jadi timeout sebelumnya terjelaskan sepenuhnya.)* *(dari laporan pengguna 14 Des 2026)* Halaman utama masih menarik `screener_latest?select=*&limit=1000` (memang sengaja, lihat catatan desain) dan **sering timeout**; halaman saham kadang **tanpa grafik**. Akar masalah: view `screener_latest` menghitung `row_number()`/`lag()` atas seluruh `supertrend_daily` yang di-join `prices` pada tiap permintaan (anon punya batas waktu ± 3 detik). Perbaikan: (1) migrasi `012_screener_latest_fast.sql`: view ditulis ulang dengan LATERAL + `LIMIT 1` (pencarian indeks), disertai pembuktian kesetaraan otomatis dengan view lama sebelum diganti; (2) `src/lib/paging.ts`: `fetchAll` dan `withRetry` mengulang otomatis saat timeout/jaringan (diuji); (3) `StockChart`: grafik tampil begitu harga dimuat, kegagalan ringkasan sinyal hanya menampilkan peringatan, konteks pasar dimuat di tahap kedua tanpa memblokir (sebelumnya berurutan dan menunggu semuanya).
- [ ] **5.5** Ukur waktu muat halaman saham sebelum dan sesudah (DevTools → Network → ukuran/waktu permintaan `screener_latest`). *Menunggu kamu; aku tidak bisa mengukur di browser.*

Selesai bila: halaman saham tidak lagi menarik seluruh `screener_latest`; paritas lulus. *Menunggu: migrasi 005, deploy, satu kali Proses Malam (atau tombol "Hitung ulang skor"), dan pengukuran 5.5.*

### FASE 6 — Log sinyal harian & forward test (M)
Ini fitur yang paling bernilai untuk membuktikan screener di luar data yang dipakai untuk menyetelnya. **Penyederhanaan dari rencana awal:** `daily_scores` (Fase 5) sudah merekam setiap sinyal tiap malam, jadi tidak ada tabel `signal_log` terpisah; yang baru hanya `signal_outcomes`.

- [x] **6.1** `supabase/migrations/006_signal_outcomes.sql` (admin saja; FK ke `daily_scores`).
- [x] **6.2** *(diganti)* Log sinyal = `daily_scores` itu sendiri. Sinyal yang dievaluasi = baris yang lolos `isTopPick` varian champion (varian lain di Fase 6B).
- [x] **6.3** `src/lib/forward.ts`: `simulateTrade` mereproduksi aturan backtest per sinyal (entry di open hari berikutnya dengan batas anti-FOMO, SL awal, auto-SL intraday dengan gap, TP parsial, breakeven, konfirmasi 2 hari, time-stop, biaya). **Terbukti: 654 transaksi backtest dari 6 mode SL direproduksi persis** (tanggal, lot, alasan, lama pegang, TP parsial, P&L, harga jual rata-rata) pada data sintetis. Juga menghitung MAE/MFE dan r5/r10/r20. `/api/forward` (POST) mengevaluasi sinyal 75 hari terakhir yang belum final; dipanggil otomatis oleh Proses Malam dan tombol "Perbarui hasil".
- [x] **6.4** `/forward` (admin): ringkasan per periode (30/60/90 hari/semua), kartu (win rate, expectancy, profit factor, rata-rata menang/kalah, tanpa 3 terbaik, terbaik/terburuk), penilaian terhadap backtest (z-score kasar, butuh ≥ 30 transaksi), tabel sinyal beserta status.
- [ ] **6.5** *(dibatalkan/ditunda)* Backfill dari skrip backtest: bernilai rendah karena sampelnya in-sample; riwayat backtest per varian ditangani impor JSON di 6B.
- [x] **6.6** `tests/forward.test.ts`: skenario tangan (gap up, tidak diperdagangkan, lot, SL, gap down, konfirmasi 2 hari, breakeven, TP parsial, time-stop, r5/r10/r20, status OPEN/WAITING), ringkasan, dan paritas dengan backtest.

Batasan yang diketahui: (a) hari tanpa bar untuk satu saham (suspensi) dianggap tidak ada, sehingga "bar berikutnya" = bar berikutnya yang ada; (b) garis Supertrend dari `supertrend_daily` dibulatkan 4 desimal (backtest tak dibulatkan): beda hanya bila close nyaris persis di garis; (c) tanpa batas modal/slot, jadi bukan kurva ekuitas portofolio (itu replay 6B.9).

Selesai bila: setelah satu kali Proses Malam, sinyal hari itu tercatat; sinyal lama otomatis terevaluasi ketika datanya cukup. *Menunggu: migrasi 006, deploy, Proses Malam.*

### FASE 6B — Lab Strategi: banding backtest, forward test, dan pemantau perubahan pola (L, dibelah: 6B-A selesai, 6B-B menunggu)
Tujuan: melihat dalam satu halaman aturan mana yang paling tahan uji, dan tahu lebih dini bila pola pasar berubah (kasus 2026 yang hanya +0,84% dibanding +38% di 2025). Backtest tetap dijalankan lokal; hasilnya diimpor. Forward test berjalan otomatis dari Proses Malam.

**6B-A (selesai 15 Des 2026)**
- [x] **6B.1** `009_backtest_runs.sql`; registry varian diperluas dengan parameter `entry.minPrice` dan **3 challenger**: `c1_minprice100`, `c2_flatalloc`, `c3_wideage` (C4 breadth ditunda). Tes menjaga: maks 4 challenger, aturan keluar identik champion, tiap challenger berbeda dari champion.
- [x] **6B.2** `backtest-sop.ts` menerima `--variant <id>` (golden 8 mode tetap identik). `npm run lab -- <csv>` (`scripts/run-lab.ts`) menjalankan semua varian pada data yang sama dan mengekspor `backtest-run.json` per varian (`scripts/lab-export.ts`, termasuk sidik jari konfigurasi).
- [x] **6B.3** Format `backtest-run.json`: `variantId, label, dataFrom, dataTo, codeHash, capital, params, trades[], equity[[tanggal, ekuitas]]`; divalidasi `validateRun` (batas ukuran dan tipe).
- [x] **6B.4** Impor di halaman `/lab` → `/api/backtests` → `backtest_runs` (idempoten menurut `variant_id + data_to + code_hash`; hapus per hasil).
- [x] **6B.5** `src/lib/lab.ts`: metrik **identik dengan laporan backtest** (terbukti pada data sintetis: CAGR, drawdown, win rate, PF, rata-rata menang/kalah, expectancy), tanpa 3/5 terbaik, bootstrap CI 95% (seed tetap), return per kuartal, scorecard 5 kriteria.
- [x] **6B.6** `/lab` tab **Backtest**: tabel perbandingan (klik baris untuk scorecard), penanda "≈ champion" bila CI tumpang-tindih, kurva pertumbuhan modal bertumpuk, peta return per kuartal.
- [x] **6B.7** `/lab` tab **Forward (per varian)**: `/api/forward` kini mengevaluasi champion + challenger; ringkasan per varian dan **selisih berpasangan vs champion** (`pairedDiff`, diuji).
- [x] **6B.11** Tes: `tests/lab.test.ts` (statistik, bootstrap, scorecard, validasi, paritas dengan laporan), `forward.test.ts` (pairedDiff), `sop.test.ts` (challenger).

**6B-B (menunggu)**
- [x] **6B.8** *(selesai 16 Des 2026)* Tab **Pola** di `/lab`: expectancy bergulir 40 transaksi (backtest + forward setelah akhir data backtest) vs rata-rata dan batas bawah CI backtest; status HIJAU/KUNING/MERAH/BELUM CUKUP dengan tindakan yang disarankan (`patternStatus`, ambang di `PATTERN`/`lab.ts`; MERAH: expectancy < 0 dan PF < 1; KUNING: di bawah batas bawah CI); diagnosis per kuartal (porsi keluar SL/flip/time-stop, TP parsial, hari pegang, skor rata-rata, porsi IHSG bullish); hasil per rezim IHSG. Kepadatan sinyal dan breadth belum.
- [ ] **6B.9** (opsional) Replay portofolio 25 slot pada sinyal forward, supaya efek C2 dan kurva ekuitas forward bisa dibandingkan dengan backtest.
- [ ] **6B.10** Aturan promosi dan pencatatan: `docs/EXPERIMENTS.md` sudah dibuat (hitungan eksperimen); promosi = ubah peran di `variants.ts` + `docs/CORE.md`.
- [ ] Uji dataran (varian tetangga) otomatis di scorecard.

**Scorecard ketahanan** (menggantikan "pilih yang return atau win rate-nya tertinggi")
Return dan win rate saja menyesatkan: SL-7 menang dengan win rate 37% tetapi profit factor 1,81, dan return mudah ditarik oleh satu transaksi besar. Setiap varian diperiksa pada:
1. Jumlah transaksi ≥ 300.
2. Tanpa 3 transaksi terbaik: expectancy > 0 dan PF > 1,2.
3. Positif pada **sedikitnya separuh dari kuartal** yang ada.
4. Max drawdown ≤ 10%.
5. Rentang kepercayaan 95% expectancy tidak melewati nol.
6. *(belum otomatis)* **Uji dataran:** varian tetangga (ambang skor ±4, breakeven ±2%, konfirmasi flip 1/2/3 hari) hasilnya mirip.
Hasilnya ditampilkan sebagai daftar lulus/gagal, bukan satu angka gabungan.

**Challenger awal** (hanya satu hal berbeda dari SL-7): C1 harga minimal Rp 100 · C2 alokasi 100% saat IHSG bearish · C3 usia tren 3–60 bar · *(C4 breadth ditunda)*.

**Syarat promosi challenger → champion**
- Lolos scorecard backtest dan uji dataran;
- ≥ 60 sinyal forward berpasangan (±2–3 bulan bursa), selisih expectancy berpasangan positif dan tidak lebih buruk dari champion, drawdown forward tidak lebih buruk;
- dicatat di `docs/EXPERIMENTS.md` dan `docs/CORE.md`.

Selesai bila: dua varian (champion dan satu challenger) hasil backtest-nya bisa diimpor dan dibandingkan di `/lab`; forward test per varian terisi dari Proses Malam; tab Pola menampilkan status. *6B-A terpenuhi di kode; menunggu migrasi 009, `npm run lab` di data riil, dan impor.*

### FASE 7 — Pelacak transaksi nyata (M) — versi ringan, tanpa migrasi
Keputusan desain: semua data yang dibutuhkan sudah ada (posisi tertutup di `portfolio_positions` dan hasil simulasi sinyal di `signal_outcomes`), jadi **tidak ada tabel/kolom baru dan `PortfolioManager` tidak diubah**. Pencocokan posisi ↔ sinyal dilakukan saat tampil (ticker sama dan tanggal entry simulasi ≤ 3 hari dari tanggal beli).

- [x] **7.1** *(dibatalkan: tidak perlu migrasi)* `007_trade_journal.sql` tidak dibuat.
- [~] **7.2** Tautan posisi ↔ sinyal dihitung saat tampil (`matchSim`), bukan disimpan. Rencana entry/SL tidak disimpan terpisah: pembanding adalah open hari entry pada simulasi dan stop keras −8%.
- [x] **7.3** Alasan keluar sudah ada di Portofolio (`exit_reason`); P&L memakai biaya standar 0,15% + 0,25% (biaya aktual broker belum dicatat).
- [x] **7.4** `src/lib/journal.ts` (+ `tests/journal.test.ts`): P&L % dan Rp bersih, **R-multiple** (1R = stop keras −8%), selisih harga beli vs open simulasi, selisih hasil nyata − simulasi, lama pegang, tanda disiplin (keluar manual, tanpa SL, SL lebih jauh dari −8%), ringkasan, dan kurva P&L kumulatif.
- [x] **7.5** `/performance` (admin): kartu (transaksi, win rate, expectancy, PF, rata-rata R, total P&L), kurva P&L kumulatif, bagian disiplin dan biaya eksekusi, rincian menurut alasan keluar, tabel transaksi tertutup dengan simulasinya.
- [x] **7.6** Penilaian terhadap backtest (sesuai / di bawah / jauh di bawah; butuh ≥ 30 transaksi) memakai `compareToBacktest` yang sama dengan halaman forward.

Batasan: posisi dibuka sebelum pencatatan sinyal (sebelum migrasi 005) tidak punya pasangan simulasi; hasil per saham memakai harga jual penuh (tidak ada TP parsial di Portofolio); biaya aktual broker belum dicatat.

Selesai bila: satu posisi yang ditutup di Portofolio muncul lengkap di `/performance` beserta pembandingnya. *Menunggu: deploy dan satu posisi nyata yang ditutup.*

### FASE 8 — Penajaman skor, **research dulu, produksi belakangan** (L, boleh dibelah)
Tidak ada perubahan skor produksi di fase ini kecuali lolos Gerbang Adopsi. Setiap eksperimen dicatat di `docs/EXPERIMENTS.md` (hipotesis, setelan, hasil, keputusan) supaya kamu tahu berapa banyak hal yang sudah dicoba (makin banyak dicoba, makin besar peluang menemukan "pola" yang hanya kebetulan).

**Alat**
- [ ] **8.1** `src/lib/stats.ts`: bootstrap rentang kepercayaan, rata-rata terpangkas (tanpa N transaksi terbaik/terburuk), uji perbedaan antar kelompok yang memperhitungkan tumpang-tindih sinyal.
- [ ] **8.2** **Walk-forward** di `scripts/backtest.ts`: bukan satu pembagian 70/30, tetapi beberapa lipatan berurutan (mis. 4 lipatan). Laporan menampilkan kestabilan IC dan hasil Top Pick per lipatan.
- [ ] **8.3** Uji dampak tiga artefak yang dikunci di `docs/CORE.md` bagian 7 (limit beli floating-point, breakeven lock, pembulatan mundur 1 tick) dengan menjalankan backtest versi "BEI-benar" sebagai varian terpisah. Realisme eksekusi: batas ARA/ARB (jual tidak bisa di harga stop jika ARB), slippage berbasis `atrPct` dan likuiditas, filter harga minimum, dan pengecualian saham dengan median return tepat sama dengan biaya (indikasi tidak bergerak).
- [ ] **8.4** Laporan standar yang selalu memuat: hasil tanpa outlier, hasil **per kuartal** (kenapa 2026 hanya +0,84% dibanding +38% di 2025?), hasil per rezim IHSG, dan ukuran sampel efektif.

**Kandidat penajaman (hanya butuh OHLCV)**
Urutan berdasarkan perkiraan nilai/risiko:

| # | Ide | Alasan | Catatan |
|---|---|---|---|
| a | Filter harga minimum & saham "beku" | median −0,40% menunjukkan banyak sinyal tak bergerak | paling murah, risiko overfitting rendah |
| b | Skor kalibrasi → probabilitas empiris | tampilkan "skor 86+ historis: capai target X%, kena stop Y% (n=…)" bukan hanya angka | murni tampilan, tidak mengubah inti |
| c | Risiko gap & ARA/ARB per saham | bagian dari 8.3 | memperbaiki ekspektasi, bukan skor |
| d | Konsentrasi: batas jumlah posisi per kelompok korelasi | tanpa data sektor, kelompokkan dengan korelasi return 60 hari | berguna untuk portofolio, bukan skor |
| e | Pemetaan sektor manual (`ticker_meta`) | kamu isi sekali untuk emiten yang sering muncul | opsional, bisa bertahap |
| f | Konteks pasar yang diuji ulang | Top Pick hampir sama bagusnya di IHSG bullish dan bearish (+4,9% vs +4,7% rata-rata 10 hari), jadi pemotongan alokasi 50% saat bearish belum terbukti | uji, lalu putuskan |
| j | Mengapa 2026 melemah | cari tahu apakah penyebabnya rezim pasar, jumlah sinyal, atau kualitas sinyal menurun | diagnosis dulu, belum perubahan aturan |
| g | Breadth sebagai filter, bukan hanya banner | persentase saham bullish sudah dihitung | uji di walk-forward |
| h | Kompresi volatilitas / rentang sempit sebelum sinyal | OHLCV cukup | kandidat fitur baru, uji bobot kecil |
| i | Analisis kegagalan: tandai alasan SL kena (gap, whipsaw, tren lemah) | belajar dari transaksi nyata dan sinyal gagal | masukan untuk penalti baru |

**Gerbang Adopsi** (sebuah perubahan masuk produksi hanya jika semuanya terpenuhi):
1. Lebih baik di **≥ 3 dari 4 lipatan** walk-forward, bukan hanya di rata-rata.
2. Tetap lebih baik setelah N transaksi terbaik dikeluarkan.
3. Tetap lebih baik setelah biaya dan slippage realistis.
4. Perubahan parameter sedikit dan masuk akal secara logika perdagangan (bukan sekadar angka yang kebetulan bagus).
5. Dijalankan dulu dalam **mode bayangan**: `SCORE_VERSION` baru dihitung berdampingan di `daily_scores` dan dicatat di forward test, minimal **60 sinyal / ±8 minggu**, sebelum menggantikan versi lama. Varian aturan (bukan hanya versi skor) dikelola sebagai challenger di `/lab` (Fase 6B).
6. Keputusan dicatat di `docs/EXPERIMENTS.md` dan `docs/CORE.md` diperbarui dengan versi baru.

Selesai bila: alat 8.1–8.4 ada, laporan walk-forward untuk skor saat ini sudah terbit, dan setiap kandidat punya keputusan (adopsi / tolak / tunda) beserta alasan.

### FASE 9 — Rapikan UI dan pengalaman pakai (L, boleh dibelah)
Dikerjakan setelah semua fungsi jalan, agar perapian tidak merusak fitur yang masih berubah. **Perilaku tidak boleh berubah**; ini refactor.

- [ ] **9.1** Pecah `Screener.tsx` (±1.550 baris) menjadi: `ScreenerFilters`, `ScreenerTable`, `ScreenerCards`, `useScreenerData`, `screener-presets.ts`.
- [ ] **9.2** Pecah `PortfolioManager.tsx` (±1.600 baris) dan `portfolio-advisor.ts` (±1.300 baris) menjadi modul-modul kecil per tanggung jawab (posisi, aksi besok, preferensi risiko, kalkulator).
- [ ] **9.3** Konsistensi: komponen status kosong/loading/error yang sama di semua halaman; hilangkan `any` di komponen.
- [ ] **9.4b** Pindahkan filter Top Pick di `Screener.tsx` (`morningBuyCandidates`, `isWideSt`, `isIdealAge`) dan `PortfolioManager.tsx` ke `isTopPick()` dari `sop.ts`, dengan uji tampilan di browser (sisa dari tugas 1.3).
- [ ] **9.4** Pastikan Top Pick tampil seragam di Screener, detail saham, dan Portofolio (satu komponen `EntryPlanCard`, sumber data `sop.ts`).
- [ ] **9.5** Aksesibilitas dasar dan cek tampilan mobile untuk halaman baru (`/forward`, `/performance`, `/admin/health`).
- [ ] **9.6** Tes golden dan paritas harus tetap hijau tanpa perubahan angka.

Selesai bila: tidak ada file komponen > ±500 baris, `npm run verify` hijau, tampilan tidak berubah kecuali yang disengaja.

### FASE 10 — Dokumentasi akhir & serah terima (S)
- [ ] **10.1** README baru: arsitektur, alur malam, penjelasan skor, daftar halaman, cara membaca `/forward` dan `/performance`.
- [ ] **10.2** `docs/RUNBOOK.md`: rutinitas harian (unggah → Proses Malam → baca Aksi Besok), mingguan (cek kesehatan data, ekspor cadangan), bulanan (tinjau forward test dan penyimpangan).
- [ ] **10.3** `docs/CORE.md` final dengan versi skor/aturan aktif dan hasil acuan.
- [ ] **10.4** Checklist rilis dan prosedur pemulihan (restore dari CSV cadangan, jalankan ulang migrasi dari nol di project Supabase kosong dan buktikan berhasil).
- [ ] **10.5** Hapus `PATCH.md` dan `PATCH-fase*.md` yang sudah diterapkan atau arsipkan ke `docs/patches/`.

Selesai bila: project Supabase kosong + README + migrasi 001–008 + upload CSV contoh menghasilkan aplikasi yang jalan penuh.

---

## 4. Urutan dan ketergantungan

```
Fase 0 → Fase 1 → Fase 2 ┐
                 → Fase 3 ┴→ Fase 4 → Fase 5 → Fase 6 → Fase 6B → Fase 7 → Fase 8 → Fase 9 → Fase 10
```
- Fase 2 dan 3 boleh bertukar urutan, tetapi keduanya harus selesai sebelum Fase 4.
- Fase 6 butuh 4 dan 5. Fase 6B butuh 1.6 (variants) dan 6. Fase 7 butuh 6 (tautan `signal_id`).
- Bagian backtest dari 6B (6B.2–6B.6) tidak bergantung pada forward test, jadi bisa dikerjakan lebih awal bila ingin langsung melihat perbandingan varian.
- Fase 8 sebagian bisa dikerjakan lebih awal (alat 8.1–8.2 tidak bergantung ke fase lain), namun **jangan mengadopsi** perubahan skor sebelum Fase 6 berjalan.
- Forward test butuh waktu berjalan. Semakin cepat Fase 6 selesai, semakin cepat bukti terkumpul. Jika ingin dipercepat, kerjakan Fase 0 → 1 → 4 → 5 → 6 lebih dulu, lalu 2, 3, 7.

---

## 5. Risiko yang dijaga

| Risiko | Pencegahan |
|---|---|
| Inti berubah tanpa sengaja saat refactor | golden test (Fase 0), paritas (Fase 1, 5) |
| Skor di layar berbeda dari yang diuji | `sop.ts` dan `scoreMetrics` satu sumber; tes paritas |
| Tersandung hasil backtest yang kebetulan bagus | Gerbang Adopsi, walk-forward, mode bayangan, `EXPERIMENTS.md` |
| Data CSV salah/terlewat merusak sinyal | Fase 4: validasi, anomali, hitung berdasarkan bar |
| Split/rights menghasilkan sinyal palsu | detektor lonjakan + status "dicurigai" di Fase 4 |
| Data pribadi (portofolio) terbuka | Fase 2 |
| Sesi terputus di tengah jalan | tugas kecil beridentitas, HANDOFF, paket patch, idempoten |
| Kehilangan data | ekspor cadangan (4.6), prosedur pemulihan (10.4) |

---

## PROGRESS

Perbarui bagian ini di akhir setiap sesi.

| Fase | Status | Tanggal | Catatan |
|---|---|---|---|
| 0 | **selesai kecuali 0.6** (tag `baseline-v0`, tindakan pengguna) | 12 Des 2026 | `npm test` hijau (lib, metrik, valuation, golden). Uji mutasi: mengubah bobot proximity 18→17 membuat golden gagal. |
| 1 | **selesai kecuali 3 tindakan pengguna** (jalankan 003, `check_schema`, kirim hasil blok C dan D) | 12 Des 2026 | `npm test` hijau (lib, metrik, valuation, SOP + paritas, golden 8 mode). Refaktor backtest-sop ke `sop.ts` menghasilkan transaksi dan ekuitas identik di 8 mode (sha golden sama). |
| 2 | **selesai dan terverifikasi keamanannya** (tersisa uji manual `/portfolio` dan `npm run build`) | 12 Des 2026 | `npm test` hijau (+ `portfolio-api`). UI tidak dapat dijalankan di lingkungan pengembangan; hanya diperiksa sintaksnya. |
| 3 | **selesai dan terverifikasi** (typecheck, tes, build, dan CI hijau di mesin pengguna; 3.3 ESLint ditunda) | 12 Des 2026 | `npm test`: 8 file tes lulus (11 dtk). Uji mutasi: mengubah penalti EMA50 0,88→0,89 membuat `scoring.test.ts` gagal. |
| 4 | **selesai dan terverifikasi pengguna (termasuk 4b)** (verify, build, unggah, anomali, `/admin/health`, ekspor 484 rb baris; 4.2 `/api/pipeline` dialihkan ke Fase 5/6) | 13 Des 2026 | Masukan pengguna dikerjakan di 4b (modal rincian, guard fraksi harga, ekspor berentang). |
| 5 | **selesai; 005 dan 012 sudah dijalankan; view 67× lebih cepat (8.381 → 125 ms); konfirmasi grafik saham dan hilangnya timeout masih ditunggu** | 14 Des 2026 | `npm test`: 10 file tes lulus (+ `scores`). |
| 6 | **selesai di kode; 006 dijalankan oleh pengguna?** (menunggu konfirmasi) | 14 Des 2026 | `npm test`: 12 file tes lulus; paritas simulator = backtest pada 654 transaksi. |
| 6B | **6B-A dan tab Pola (6B.8) selesai; Lab sudah berisi hasil riil (11 varian)**; tersisa replay portofolio (6B.9), uji dataran otomatis, kepadatan sinyal/breadth | 16 Des 2026 | `npm test`: 13 file tes lulus; statistik lab identik dengan laporan backtest. |
| 7 | **selesai di kode (versi ringan, tanpa migrasi); menunggu deploy dan posisi nyata yang ditutup** | 16 Des 2026 | `npm test`: 14 file tes lulus. |
| 8 | belum | | |
| 9 | belum | | |
| 10 | belum | | |

### HANDOFF terakhir
**Fase 0 (12 Des 2026).** Selesai: `docs/CORE.md`; `tests/golden.test.ts` + `tests/golden/*.json` (konstanta inti, Supertrend/skor pada ref.json, simulasi SOP 3 mode pada data sintetis); README + `.env.example` + `.gitignore` disinkronkan; `package.json` (script `sop`, `backtest:sop`, `test` + valuation + golden); link nav Portofolio; arsip backtest ke `docs/backtest-archive/` + `INDEX.md`; default `--sl-mode` = `two_day_flip`; tes `metrics.test.ts` yang gagal diperbaiki.
**Fase 1 (12 Des 2026).** Selesai: 003 (portfolio_positions, flips60/er30, view dengan dua kolom itu), `src/lib/variants.ts` (8 varian), `src/lib/sop.ts` (tick BEI, Top Pick, entry, SL awal, evaluasi EOD, TP parsial), `backtest-sop.ts` direfaktor memakainya (golden 8 mode identik), `portfolio-advisor.ts` mengekspor ulang dari `sop.ts`, `StockChart.tsx` memakai `entryLimitPrice`, `tests/sop.test.ts` (aturan + paritas aplikasi↔backtest 250/250), `scripts/check-schema.ts`, `supabase/diagnostics/check_schema.sql`, golden diperluas ke 8 mode. Temuan: advisor sudah memakai aturan SL-7; tiga artefak perilaku dikunci (CORE bagian 7).
Belum: pengguna menjalankan 003 + diagnostik dan mengirim hasil blok C dan D; sisa 1.3 (Screener/PortfolioManager) ditunda ke 9.4b. File disentuh: lihat `PATCH-fase1.md`. Untuk Fase 2: kebutuhan `check_schema.sql` blok C dan D; tulis-data portofolio lewat `/api/portfolio` memakai pola `/api/watchlist`.

**Fase 1b (12 Des 2026).** Dari hasil Windows pengguna: (1) `tests/golden.test.ts` gagal karena `--import` diberi path `C:\...` (harus URL file://); diperbaiki + stderr subproses ditampilkan + `test:golden:update` memakai flag `--update` (bukan sintaks env var POSIX). (2) `check:schema` salah melaporkan "kolom kurang" padahal penyebabnya hak akses (service_role belum punya GRANT pada portfolio_positions dan view screener_latest); skrip kini menampilkan error asli dan 003 menambahkan grant service_role.
**Fase 2 (12 Des 2026).** Selesai: `/api/portfolio`, `src/lib/portfolio-api.ts` + tes, `AdminLoginCard`, PortfolioManager/Screener/StockChart lewat API, batas upload, migrasi 010 dan 011, `scripts/check-security.ts`, `scripts/env.ts`. Belum: pengguna deploy kode, jalankan 010 (setelah deploy), jalankan `npm run check:security`, kirim hasil blok E `check_schema.sql`. Untuk Fase 3: `tsc` global tersedia di lingkungan pengembangan tetapi paket React/Next tidak, jadi tugas 3.3 harus dijalankan di mesin pengguna.

**Fase 3 (12 Des 2026).** Selesai: `scoring.test.ts`, `csv.test.ts`, `tests/run-all.mjs`, `tsconfig.tools.json`, scripts `typecheck`/`verify`, `.github/workflows/ci.yml`, `.nvmrc`, perbaikan tipe di `tests/metrics.test.ts` dan `scripts/backtest.ts`, `valuation.ts` memakai `getIdxTick`, 003 mencabut hak view yang tak bermakna (REFERENCES/TRIGGER/TRUNCATE). Belum: ESLint dan pengurangan `any` (3.3), CI belum pernah dijalankan, `npm run typecheck` belum dicoba di mesin pengguna (sandbox tidak punya tipe React/Next sehingga file UI tidak bisa diperiksa tipenya di sini; kemungkinan ada temuan baru). Untuk Fase 4: tes baru cukup ditaruh di `tests/*.test.ts`.

**Fase 4 (13 Des 2026).** Selesai: `quality.ts`, `pipeline.ts`, `/api/quality`, migrasi 008, `UploadClient` bertahap + ringkasan malam, `/admin/health` + ekspor cadangan, `tests/quality.test.ts`. Belum: `/api/pipeline` (ditunda), deteksi saham beku (8.3), tombol "ulangi dari langkah gagal". UI (`UploadClient`, `HealthClient`) hanya diperiksa sintaksnya di sandbox; typecheck penuh ada di mesin pengguna. Untuk Fase 5: `topPicksFromRows` sudah menghitung skor di klien dari `screener_latest`; Fase 5 memindahkannya ke server (`daily_scores`).

**Fase 4b (13 Des 2026).** Masukan pengguna: (1) temuan tinggi harus bisa dilihat rinciannya SEBELUM memutuskan → modal `ReviewModal` di `UploadClient` (tombol Batal/Lanjutkan, Esc = batal); (2) saham harga rendah (Rp 1 → 2) salah ditandai → `findPriceAnomalies` mengabaikan perubahan ≤ 3 fraksi harga (`getIdxTick`); (3) ekspor cadangan 484 rb baris terlalu besar → rentang tanggal + preset + "sejak cadangan terakhir" (tersimpan di `localStorage` kunci `ans.backup.lastTo`). `tests/run-all.mjs` kini memperingatkan bila sebuah tes selesai tanpa keluaran apa pun: di mesin pengguna `valuation.test.ts` tidak mencetak "valuation OK" sejak runner baru (di sandbox mencetak); penyebab belum diketahui, menunggu hasil `node --experimental-strip-types --import ./tests/register.mjs tests/valuation.test.ts` dari pengguna.

**Fase 5 (13 Des 2026).** Selesai: 005, `scores.ts`, `/api/scores`, `UploadClient` (langkah skor + ringkasan dari hasilnya), `StockChart` (daily_scores + fallback), kartu "Skor tersimpan" + tombol hitung ulang di `/admin/health`, `tests/scores.test.ts`, `check-schema`/`check-security` mencakup tabel baru (005, 008). Teka-teki "valuation OK" hilang: terselesaikan, bukan masalah tes; keluaran proses anak dengan `stdio: inherit` hilang di konsol Windows, runner baru menangkap dan mencetaknya. Untuk Fase 6: `daily_scores` hanya berisi baris eligible tanggal terbaru dan riwayatnya baru mulai terkumpul sejak malam pertama; log sinyal (pool skor ≥ 60) dapat dibuat dari `computeDailyScores` yang sama, ditambah metrik (usia tren, jarak ST, likuiditas) dari `screener_latest`.

**Fase 5b (14 Des 2026).** Lihat 5b di atas. Pelajaran: view dengan fungsi window atas seluruh tabel adalah bom waktu seiring data bertambah (dan `Rebuild 120 bar` memperbesar `supertrend_daily`); data terbaru per saham sebaiknya dicari lewat indeks. Hipotesis penyebab grafik hilang (belum direproduksi): permintaan `screener_latest` per saham timeout lalu `throw` menggantikan seluruh halaman, dan perubahan Fase 5 membuat permintaan konteks berurutan sehingga halaman menunggu lebih lama. Bila grafik masih hilang setelah 5b, butuh pesan di layar dan galat di Console.

**Pengukuran 5b.** Sebelum: 8.381 ms (WindowAgg + Incremental Sort atas 146.146 baris, 8.029 ms di window). Sesudah: 125 ms (1.115 × index scan backward + Memoize). Rencana baru juga memakai `idx_st_signal` (indeks parsial dari 012). Jumlah baris keluaran sama (1.068). Fakta ini memastikan 012 lolos pembuktian kesetaraan (bila tidak, skrip batal dan view lama tetap aktif, sehingga rencana lama yang terlihat).

**Fase 6 (14 Des 2026).** Selesai: 006, `forward.ts`, `forward-stats.ts`, `/api/forward`, `/forward`, langkah forward di `UploadClient`, `check-schema`/`check-security` mencakup `signal_outcomes`, `tests/forward.test.ts`. Temuan: skenario TP parsial menunjukkan SL breakeven (+8%) mendominasi SL ketat Low-3-hari bila keduanya berlaku di hari yang sama; artefak floating-point breakeven (beli 1000 → SL 1000) ikut tereproduksi di simulator (sengaja, lihat CORE bagian 7). Untuk Fase 6B: `simulateTrade(sig, prior, bars, params)` sudah menerima parameter varian, jadi challenger cukup didaftarkan di `variants.ts` dan dievaluasi dengan loop yang sama; `signal_outcomes` sudah berkunci `variant_id`. Mode chandelier tidak didukung di forward (tidak ada ATR tersimpan).

**Hasil Lab riil pertama (15 Des 2026).** Pengguna mengimpor 11 varian. Temuan: semua varian saling "≈ champion" (CI expectancy tumpang-tindih), batas bawah CI expectancy positif di semua mode keluar (keunggulan ada di sinyal, bukan mode keluar), SL-7 positif di 4/7 kuartal (konsistensi lemah), C1 efek nihil (3 transaksi), C2 CAGR +30,5% tetapi DD −9,0% (trade-off, ditunda), C3 hampir sama (batas usia = dataran). Detail di `docs/EXPERIMENTS.md`. Kandidat berikutnya: C4 breadth dan analisis per rezim IHSG karena kelemahan utama adalah konsistensi antar kuartal.
**Fase 7 (16 Des 2026).** `journal.ts` + `/performance`. Catatan: pencocokan posisi ↔ sinyal memakai `entry_date` simulasi (champion); `signal_outcomes` hanya ada sejak migrasi 006, sehingga transaksi lama tidak punya pembanding. Pembacaan kurva/peta kuartal pengguna dicatat di `docs/EXPERIMENTS.md` (keuntungan terkonsentrasi di 2025-Q3/Q4; 2026 ≈ +0,2%; pola kuartal identik di semua varian; hanya satu peralihan rezim sehingga filter regime berisiko overfit). Konfirmasi pengguna: grafik saham sudah langsung muncul.
**Tab Pola (16 Des 2026).** `lab.ts` bertambah: `rollingStats`, `periodBreakdown`, `regimeSplit`, `patternStatus`, `outcomesToTrades` (+ tes tangan). Forward ikut deret bergulir hanya untuk transaksi yang selesai setelah `dataTo` backtest agar tidak dihitung ganda; rezim IHSG forward belum disimpan per transaksi sehingga tabel rezim memakai backtest saja.
**Galat build pengguna (15 Des 2026).** `StockChart` mengimpor `withRetry` dari `supabase-browser`, tetapi repo pengguna belum memiliki `paging.ts`/`supabase-browser.ts` baru dari patch 5b (hanya migrasi 012 yang dijalankan). Dibuat `patch-fase6b-fix.zip` berisi tiga berkas itu. Pelajaran: patch kumulatif hanya memuat berkas yang berubah; urutan penerapan wajib berurutan.
**Perbaikan grafik saham (15 Des 2026).** Laporan pengguna: grafik tidak muncul saat halaman pertama dibuka, muncul setelah klik tab. Penyebab paling mungkin: efek `createChart` bergantung pada `useRef` kontainer yang baru dirender setelah `loading` selesai; bila efek sempat berjalan sebelum kontainer terpasang dan dependensinya tidak berubah lagi, grafik tidak pernah dibuat (klik tab mengubah dependensi sehingga dibuat ulang). Perbaikan: kontainer disimpan sebagai STATE (callback ref) dan masuk dependensi efek; rentang tampilan diterapkan lagi setelah tata letak (requestAnimationFrame). Pola yang sama dipakai di grafik `/lab`. Belum direproduksi di browser; menunggu konfirmasi pengguna.
**Fase 6B-A (15 Des 2026).** Lihat 6B-A di atas. Catatan teknis: parameter baru `entry.minPrice` (0 = nonaktif, sehingga golden tetap identik); `isTopPick` menerima `close`; forward kini mengevaluasi 4 varian aktif sekaligus (bar dimuat sekali). Per-transaksi C2 identik dengan champion (hanya ukuran posisi berbeda); efeknya baru terlihat di backtest portofolio atau replay 6B.9. Mode chandelier tidak didukung di forward.

Terverifikasi (Fase 0): rerun backtest SL-7 pada CSV riil menghasilkan angka identik dengan acuan (Rp 1.392.933.294 / 420 transaksi), sehingga kode dan data saat ini konsisten dengan laporan lama. Belum: 0.6 tag `baseline-v0` (tindakan pengguna).
File disentuh: lihat `PATCH-fase0.md` bagian B. Catatan untuk Fase 1: migrasi 003 hilang (butuh skema Supabase aktual dari pengguna: hasil `\d portfolio_positions` / Table Editor), `portfolio-advisor.ts` perlu diperiksa terhadap aturan SL-7, `backtest-sop.ts` adalah satu-satunya tempat aturan exit SL-7 saat ini.

### Keputusan yang sudah diambil
- 12 Des 2026: SOP final = Skenario A (25 slot × 4%) + SL-7 `two_day_flip` (BE +8%, konfirmasi 2 hari). Bukan `eod_hybrid`.

- 12 Des 2026: dibuat halaman `/lab` (Fase 6B) untuk membandingkan semua varian backtest dan forward test, plus pemantau perubahan pola. Hasil backtest tetap dijalankan lokal lalu diimpor sebagai JSON.

- 12 Des 2026 (Fase 1): migrasi 003 pada database BARU membuat `portfolio_positions` dengan RLS aktif tanpa policy publik (aman secara bawaan); pada database yang sudah berjalan hak akses tidak diubah.
- 12 Des 2026 (Fase 1): tiga artefak perilaku (limit beli floating-point, breakeven lock backtest vs UI, pembulatan mundur 1 tick) SENGAJA dikunci agar hasil acuan tidak bergeser; dicatat di `docs/CORE.md` bagian 7 dan diuji di tugas 8.3.

- 13 Des 2026 (Fase 4b): temuan harga yang hanya berbeda ≤ 3 fraksi tidak ditandai (saham gocap bergerak 1 tick = puluhan persen).
- 12 Des 2026 (Fase 3): ESLint ditunda sampai pengguna menjalankan `npm i -D eslint@8 eslint-config-next@14` (mengubah `package-lock.json` yang tidak bisa dibuat ulang tanpa jaringan).
- 12 Des 2026 (Fase 2): **portofolio hanya-admin** (baca dan tulis lewat `/api/portfolio`); pengunjung biasa tidak melihat penanda posisi di Screener/StockChart. Alasan: temuan diagnostik menunjukkan data posisi terbuka untuk siapa pun dengan kunci publik.

_(tambahkan keputusan berikutnya di sini)_

### Perubahan pada kontrak (bagian 2)
- Fase 1: id varian memakai pola `sl0_baseline` … `sl7_two_day_flip` (champion). Fungsi di `sop.ts`: `isTopPick`, `stDistance`, `entryLimitPrice`, `allocationRp`, `initialSl`, `buildEntryPlan`, `evaluateEod`, `partialTpTriggered`, `tightSlAfterPartial`, `floorToIdxTick` (UI, sadar fraksi BEI), `floorToIdxTickBt` (backtest). `evaluateEod` dan `initialSl` menjadi dasar `forward.ts` (Fase 6).
