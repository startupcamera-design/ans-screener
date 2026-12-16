# CORE: inti ANS Screener yang dikunci

Dokumen ini adalah sumber kebenaran untuk apa yang **tidak boleh berubah tanpa disengaja**. Nilai-nilai di bawah dijaga oleh `tests/golden.test.ts` (dijalankan oleh `npm test`).
Perubahan hanya boleh lewat Gerbang Adopsi di `MASTERPLAN.md` (Fase 8), lalu: perbarui dokumen ini, jalankan `npm run test:golden:update`, dan commit bersama alasannya.

Versi: `SCORE_VERSION = v1` (W4 + Varian D) · SOP = Skenario A + SL-7 · ditetapkan 12 Des 2026.

## 1. Supertrend
| Parameter | Nilai | Lokasi |
|---|---|---|
| ATR period | 10 | `ST_PERIOD` di `src/lib/config.ts` |
| Multiplier | 1.5 | `ST_MULT` |
| Sumber | (High + Low) / 2 | `src/lib/supertrend.ts` |
| ATR | RMA (Wilder), seed SMA | `src/lib/supertrend.ts` |
| Jendela hitung | 400 bar terakhir per ticker | `WINDOW` di `src/app/api/recompute/route.ts` |
| Indeks pasar | `COMPOSITE.JK` | `INDEX_TICKER` |

Supertrend dicocokkan dengan Pine Script TradingView (`tests/lib.test.ts`, selisih 0).

## 2. Skor (0–100), hanya untuk saham bullish yang likuid
Filter keras: tren bullish **dan** rata-rata nilai transaksi 20 hari ≥ **Rp 500.000.000** (`MIN_AVG_VALUE`).

| Faktor | Bobot | Catatan |
|---|---:|---|
| Kedekatan ke garis (`proximity`) | 18 | 0 pada ≤ 0,2 ATR; penuh 0,5–2 ATR; turun ke 0 di 4 ATR |
| Kualitas tren (`trendQuality`) | 28 | rata-rata: di atas EMA50, ADX, higher low, ER30, bersih dari flip |
| Umur tren (`trendAge`) | 20 | 5–40 bar = penuh; < 2 bar 0,2; 2–4 bar 0,6; > 40 bar 0,6 |
| Kedalaman koreksi (`pullback`) | 16 | penuh bila retrace ≤ 15%, 0 di 50% |
| Volume mengering (`volume`) | 18 | rasio vol 5/20 hari ≤ 0,8 penuh, ≥ 1,3 nol |
| Risk/reward, pola candle, kekuatan relatif | 0 | dinonaktifkan (IC negatif/tidak berguna di backtest) tetapi tetap dihitung untuk laporan IC |

Penalti struktural **Varian D** (dikalikan ke skor):
- di bawah EMA50 ×0,88
- return 60 bar ≤ 0 ×0,92
- flips60 ≥ 4 → ×0,93; = 5 → ×0,85; ≥ 6 → ×0,75
- ER30 < 0,18 dan bukan "healthy uptrend base" ×0,90

*Healthy uptrend base*: di atas EMA50, ret60 ≥ +8%, flips60 ≤ 2.

## 3. SOP final: Skenario A + SL-7 (`two_day_flip`)
| Komponen | Parameter | Eksekusi |
|---|---|---|
| Syarat entry | skor ≥ 86, tren bullish, usia tren 5–40 bar, jarak ke garis Supertrend ≤ 8% | hanya tren yang sudah terkonfirmasi |
| Anti-FOMO | limit beli maks +1,5% dari close kemarin | gap up melewati batas = order batal |
| Alokasi | 25 slot × 4% modal (Rp 40 juta pada modal Rp 1 miliar); IHSG bearish dipangkas 50% | |
| Proteksi awal | hard auto-SL −8,0% dari **harga beli**, dibulatkan ke fraksi BEI | dipasang begitu order match |
| Breakeven lock | floating profit ≥ +8,0% | SL naik ke harga beli +0,5% |
| TP parsial | lonjakan ≥ +12% sehari atau ≥ +15% total | jual 50% lot; SL sisa lot = 1 tick di bawah low 3 hari (jika lebih tinggi dari SL aktif) |
| Sinyal keluar utama | close < Supertrend **2 hari berturut-turut** | hari ke-1 ditahan bila rugi > −5%; jual penuh besok pagi pada hari ke-2 (atau langsung hari ke-1 bila rugi ≤ −5%) |
| Time-stop | usia pegang ≥ 20 hari bursa dan profit < +4% | keluar |
| Biaya | beli 0,15% + jual 0,25% | |

Dua "8%" yang berbeda: **jarak ST ≤ 8%** adalah filter entry (dari garis Supertrend); **SL −8%** adalah stop keras dari harga beli. Jangan digabung.

Aturan SOP kini ada di **satu tempat**: parameter di `src/lib/variants.ts` (champion = `sl7_two_day_flip`), logika di `src/lib/sop.ts`. `scripts/backtest-sop.ts`, `portfolio-advisor.ts` (re-export), dan `StockChart.tsx` memakainya. Perubahan perilaku dijaga `tests/golden.test.ts` (8 mode SL) dan `tests/sop.test.ts`.

## 4. Format data harian
CSV dengan kolom `Ticker, Date/Time, Open, High, Low, Close, Volume(Unit)`. Baris `COMPOSITE` = IHSG. Tanggal `dd/mm/yyyy` atau `yyyy-mm-dd`.

## 5. Hasil acuan (data riil 13 Jun 2025 – 23 Nov 2026, modal Rp 1 miliar)
| Metrik | SL-7 `two_day_flip` |
|---|---:|
| Modal akhir | Rp 1.392.933.294 (+39,29%) |
| CAGR / Max DD | +25,94% / −7,90% |
| Transaksi / win rate | 420 / 37,38% |
| Profit factor / expectancy | 1,81 / +3,00% |
| Avg menang / avg kalah | +17,52% / −5,66% |
| Pertumbuhan per tahun | 2025: +38,13% · 2026: +0,84% |

**Pembaruan 15 Des 2026 (data s/d 15 Des 2026, lewat `/lab`):** SL-7 = 429 transaksi, win rate 36,8%, expectancy +2,85% [CI 95% 1,33; 4,70], PF 1,76, tanpa 3 terbaik +2,03%, CAGR +24,2%, max DD −7,9%, positif di 4 dari 7 kuartal. Selisih antar mode keluar tidak signifikan secara statistik (lihat `docs/EXPERIMENTS.md`). Angka di tabel di atas tetap menjadi acuan verifikasi rerun untuk data s/d 23 Nov 2026.

**Status verifikasi:** angka di atas diambil dari `docs/backtest-archive/backtest-sl-two_day_flip/sop-report.md`. Belum dijalankan ulang di Fase 0 karena data CSV riil tidak ada di repo. **Tugas untukmu:** jalankan
`npm run backtest:sop -- ./folder-csv-anda --out hasil-fase0`
dan pastikan modal akhir = Rp 1.392.933.294 dengan 420 transaksi. Bila berbeda, catat penyebabnya di `MASTERPLAN.md` (Keputusan).

## 6. Penjaga otomatis
- `tests/golden.test.ts`: konstanta inti; keluaran Supertrend, metrik, dan skor pada `tests/ref.json`; simulasi SOP (`baseline`, `eod_hybrid`, `two_day_flip`) pada data sintetis deterministik.
- Perubahan sengaja: `npm run test:golden:update`, lalu commit `tests/golden/*.json`.
- `tests/sop.test.ts`: registry varian, aturan Top Pick/entry/exit, dan **paritas skor** aplikasi (baris DB → `metricsFromDb`) vs backtest (`computeMetrics` langsung): 250 titik, selisih skor maks 0, keputusan Top Pick identik.

## 7. Perilaku yang sengaja dikunci (artefak yang diketahui)
Tiga hal berikut ditemukan saat memusatkan aturan di Fase 1. Dibiarkan apa adanya agar hasil acuan (Rp 1.392.933.294 / 420 transaksi) tidak bergeser. Dampaknya akan diuji lewat Gerbang Adopsi (Fase 8, tugas 8.3).
1. **Limit beli.** `close × 1,015` di floating-point bisa jatuh tepat di bawah kelipatan fraksi: close 1000 → 1014,9999… → limit **1010**, bukan 1015. Terjadi pada backtest dan aplikasi sama-sama.
2. **Breakeven lock.** `harga beli × 1,005` di backtest dibulatkan ke bawah dan terkena artefak yang sama (beli 1000 → SL BE **1000**, bukan 1005). `calcBreakevenLockPrice` di UI membulatkan ke atas, sehingga UI menyarankan 1005. Selisih ≤ 1 tick, hanya pada harga yang tepat di kelipatan fraksi.
3. **Mundur 1 tick melewati batas fraksi.** Backtest memakai `floorToIdxTickBt` (200 − 1 tick = 198); UI memakai `floorToIdxTick` yang sadar batas fraksi BEI (200 − 1 tick = 199). Hanya berbeda di sekitar harga 200, 500, 2.000, 5.000 saat mundur ≥ 1 tick (filter jarak ST dan SL ketat setelah TP parsial).
