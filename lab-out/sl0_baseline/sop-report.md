# Hasil Simulasi Portofolio SOP ANS Screener

## 1. Parameter Simulasi
- **Mode Stop Loss:** **SL-0: Baseline (Supertrend - 1 tick)**
- **Periode Uji:** 2025-06-13 s/d 2026-12-15 (368 hari bursa)
- **Modal Awal:** Rp 1.000.000.000
- **Alokasi per Saham:** Rp 40.000.000 (IHSG Bullish) / Rp 20.000.000 (IHSG Bearish) · Maks posisi aktif: 25
- **Aturan Entry:** Skor ≥ 86, Risiko SL ≤ -8,0%, Usia Tren 5–40 bar, Limit Beli Maks +1,5% (Anti-FOMO)
- **Aturan Exit & TP:** Auto-SL Intraday (two_day_flip), Trailing SL, TP Parsial 50% (+12% harian / +15% total), Time-Stop 20 bar (< +4%)
- **Biaya Transaksi:** Beli 0.15% + Jual 0.25%

## 2. Kinerja Pertumbuhan Modal
- **Modal Awal:** Rp 1.000.000.000
- **Modal Akhir:** **Rp 1.325.840.968** (termasuk 8 posisi masih terbuka di akhir periode)
- **Total Pertumbuhan Modal:** **+32.58%** (Rp 325.840.968)
- **Rata-rata Pertumbuhan Tahunan (CAGR):** **+20.66% / tahun**
- **Max Drawdown Portofolio (dari puncak ekuitas):** **-6.08%**
- **Puncak Posisi Terbuka Bersamaan:** 25 saham (maks modal terpakai ~Rp 1.000.000.000)

## 3. Statistik Transaksi (Closed Trades)
- **Total Transaksi Selesai:** 537 transaksi (178 profit · 359 rugi)
- **Win Rate:** **33.15%**
- **Profit Factor:** **1.58**
- **Rata-rata Gain saat Profit (Avg Win):** **+15.36%**
- **Rata-rata Loss saat Rugi (Avg Loss):** **-4.77%**
- **Rata-rata Return per Transaksi (Expectancy):** **+1.91%**
- **Maksimal Gain (1 Transaksi):** **+144.08% (RMKE.JK · 2025-08-11 → 2025-10-20)**
- **Maksimal Loss (1 Transaksi):** **-10.61% (BMTR.JK · 2026-12-07 → 2026-12-08)**
- **Rata-rata Lama Hold:** 9.5 hari bursa
- **Order Dibatalkan Anti-FOMO (Gap Up > +1,5%):** 118 kali
- **Order Terlewat karena Kas Tidak Cukup:** 0 kali

## 4. Progres Pertumbuhan Modal per Tahun
| Tahun | Saldo Awal Tahun | Saldo Akhir Tahun | Pertumbuhan | Transaksi Selesai | Win Rate | Net P&L Realized |
|---|---:|---:|---:|---:|---:|---:|
| 2025 | Rp 1.000.000.000 | Rp 1.315.807.501 | **+31.58%** | 253 | 37.9% | Rp 232.126.014 |
| 2026 | Rp 1.315.807.501 | Rp 1.325.840.968 | **+0.76%** | 284 | 28.9% | Rp 90.285.276 |

## 5. Breakdown Berdasarkan Alasan Exit
| Alasan Exit | Jumlah | Porsi | Rata-rata P&L % | Total P&L Rp |
|---|---:|---:|---:|---:|
| AUTO_SL_INTRADAY | 482 | 89.8% | +1.96% | Rp 301.456.141 |
| BEARISH_FLIP | 28 | 5.2% | +2.32% | Rp 16.407.971 |
| TIME_STOP | 27 | 5.0% | +0.55% | Rp 4.547.178 |
