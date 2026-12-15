# Hasil Simulasi Portofolio SOP ANS Screener

## 1. Parameter Simulasi
- **Mode Stop Loss:** **SL-5: Hybrid + Early Breakeven (+6%)**
- **Periode Uji:** 2025-06-13 s/d 2026-12-15 (368 hari bursa)
- **Modal Awal:** Rp 1.000.000.000
- **Alokasi per Saham:** Rp 40.000.000 (IHSG Bullish) / Rp 20.000.000 (IHSG Bearish) · Maks posisi aktif: 25
- **Aturan Entry:** Skor ≥ 86, Risiko SL ≤ -8,0%, Usia Tren 5–40 bar, Limit Beli Maks +1,5% (Anti-FOMO)
- **Aturan Exit & TP:** Auto-SL Intraday (two_day_flip), Trailing SL, TP Parsial 50% (+12% harian / +15% total), Time-Stop 20 bar (< +4%)
- **Biaya Transaksi:** Beli 0.15% + Jual 0.25%

## 2. Kinerja Pertumbuhan Modal
- **Modal Awal:** Rp 1.000.000.000
- **Modal Akhir:** **Rp 1.341.782.647** (termasuk 13 posisi masih terbuka di akhir periode)
- **Total Pertumbuhan Modal:** **+34.18%** (Rp 341.782.647)
- **Rata-rata Pertumbuhan Tahunan (CAGR):** **+21.62% / tahun**
- **Max Drawdown Portofolio (dari puncak ekuitas):** **-7.74%**
- **Puncak Posisi Terbuka Bersamaan:** 25 saham (maks modal terpakai ~Rp 1.000.000.000)

## 3. Statistik Transaksi (Closed Trades)
- **Total Transaksi Selesai:** 459 transaksi (159 profit · 300 rugi)
- **Win Rate:** **34.64%**
- **Profit Factor:** **1.64**
- **Rata-rata Gain saat Profit (Avg Win):** **+16.99%**
- **Rata-rata Loss saat Rugi (Avg Loss):** **-5.32%**
- **Rata-rata Return per Transaksi (Expectancy):** **+2.41%**
- **Maksimal Gain (1 Transaksi):** **+145.01% (EURO.JK · 2026-02-24 → 2026-05-06)**
- **Maksimal Loss (1 Transaksi):** **-13.05% (ASPR.JK · 2026-04-16 → 2026-04-17)**
- **Rata-rata Lama Hold:** 11.8 hari bursa
- **Order Dibatalkan Anti-FOMO (Gap Up > +1,5%):** 106 kali
- **Order Terlewat karena Kas Tidak Cukup:** 0 kali

## 4. Progres Pertumbuhan Modal per Tahun
| Tahun | Saldo Awal Tahun | Saldo Akhir Tahun | Pertumbuhan | Transaksi Selesai | Win Rate | Net P&L Realized |
|---|---:|---:|---:|---:|---:|---:|
| 2025 | Rp 1.000.000.000 | Rp 1.341.927.869 | **+34.19%** | 212 | 39.2% | Rp 216.039.975 |
| 2026 | Rp 1.341.927.869 | Rp 1.341.782.647 | **-0.01%** | 247 | 30.8% | Rp 119.010.938 |

## 5. Breakdown Berdasarkan Alasan Exit
| Alasan Exit | Jumlah | Porsi | Rata-rata P&L % | Total P&L Rp |
|---|---:|---:|---:|---:|
| AUTO_SL_INTRADAY | 180 | 39.2% | -3.90% | Rp -227.294.950 |
| BEARISH_FLIP | 245 | 53.4% | +7.33% | Rp 558.380.796 |
| TIME_STOP | 34 | 7.4% | +0.29% | Rp 3.965.067 |
