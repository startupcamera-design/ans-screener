# Arsip backtest: setelan → hasil → kesimpulan

Periode data riil: 13 Jun 2025 – 23 Nov 2026 (352 hari bursa), modal Rp 1 miliar, biaya beli 0,15% + jual 0,25%, entry Skor ≥ 86 · SL ≤ 8% · usia tren 5–40 · limit +1,5%.
Seluruh run memakai data yang sama, sehingga **semua pemilihan di sini bersifat in-sample** (lihat catatan di bawah).

## A. Perbandingan mode stop-loss (Skenario A: 25 slot × Rp 40 juta)
| Folder | Mode | Total | CAGR | Max DD | Transaksi | Win rate | PF | Expectancy |
|---|---|---:|---:|---:|---:|---:|---:|---:|
| `backtest-sl-baseline` | SL-0: Supertrend − 1 tick | +33,89% | +22,52% | −6,08% | 522 | 33,72% | 1,63 | +2,04% |
| `backtest-sl-buf1` | SL-1: buffer ST −1,0% | +28,66% | +19,17% | −7,36% | 475 | 35,16% | 1,54 | +1,97% |
| `backtest-sl-buf15` | SL-2: buffer ST −1,5% | +30,46% | +20,33% | −7,98% | 462 | 36,15% | 1,57 | +2,18% |
| `backtest-sl-eod_hybrid` | SL-3: hard −8% + BE +10% + EOD flip | +35,50% | +23,55% | −7,17% | 433 | 37,88% | 1,70 | +2,77% |
| `backtest-sl-atr_chandelier` | SL-4: Chandelier ATR | +32,48% | +21,62% | −7,37% | 443 | 37,25% | 1,61 | +2,42% |
| `backtest-sl-early_be6` | SL-5: hybrid + BE +6% | +35,00% | +23,23% | −7,74% | 449 | 35,19% | 1,69 | +2,55% |
| `backtest-sl-ratchet_lock` | SL-6: hybrid + ratchet 6/12/20% | +33,79% | +22,46% | −7,21% | 461 | 36,88% | 1,64 | +2,36% |
| **`backtest-sl-two_day_flip`** | **SL-7: hybrid + konfirmasi flip 2 hari (BE +8%)** | **+39,29%** | **+25,94%** | −7,90% | 420 | 37,38% | **1,81** | **+3,00%** |

**Kesimpulan:** SL-7 dipilih sebagai SOP final (modal akhir, profit factor, dan expectancy tertinggi). Selisih antar mode hybrid kecil dibanding ketidakpastian dengan ± 420–520 transaksi, jadi pemilihan ini harus dikonfirmasi lewat forward test (Fase 6/6B di MASTERPLAN).

## B. Skenario ukuran posisi (mode SL belum ditandai di laporan)
| Folder | Alokasi × slot | Total | CAGR | Max DD | Transaksi | Win rate | PF | Catatan |
|---|---|---:|---:|---:|---:|---:|---:|---|
| `backtest-sop-A` | Rp 40 juta × 25 | +33,89% | +22,52% | −6,08% | 522 | 33,72% | 1,63 | **identik dengan SL-0 baseline**; bukan SL-7 |
| `backtest-sop-B` | Rp 100 juta × 10 | +22,05% | +14,88% | −8,63% | 281 | 32,03% | 1,32 | konsentrasi tinggi, hasil lebih buruk |
| `backtest-sop-out` | Rp 10 juta × 100 | +8,46% | +5,81% | −2,28% | 656 | 32,47% | 1,48 | run lama; hanya ± separuh modal terpakai, CAGR terdilusi |

**Kesimpulan:** Skenario A (25 slot × 4%) dipilih.

## C. Audit kualitas skor (`backtest-out/`, `scripts/backtest.ts`)
Isi: `backtest-report.md` dan `backtest-buckets.csv`. Ringkasan (periode TEST ≥ 24 Jun 2026, horizon 10 hari bursa, entry open t+1, biaya 0,4%): IC skor total TRAIN 0,073 → TEST 0,077; Top Pick (skor ≥ 86 & SL ≤ 8%) rata-rata +3,05% vs −0,62% pasar bullish; kuintil Q5 − Q1 = +3,68%.

## Catatan interpretasi
- Bobot, ambang 86, batas SL 8%, usia tren 5–40 dan mode SL semuanya dipilih pada periode data yang sama. Pembagian train/test di laporan audit tidak murni out-of-sample bila test ikut dipakai memilih konfigurasi.
- Hasil per tahun SL-7: 2025 +38,13% vs 2026 +0,84%. Keunggulan terkonsentrasi di 2025.
- Median return −0,40% (= biaya) muncul di banyak kelompok: banyak sinyal pada saham yang hampir tidak bergerak.
- Run baru ditaruh di folder `backtest-*/` di akar repo (di-`.gitignore`); pindahkan ke arsip ini hanya bila perlu disimpan.
