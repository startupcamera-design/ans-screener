# Hasil Simulasi Portofolio SOP ANS Screener

## 1. Parameter Simulasi
- **Mode Stop Loss:** **SL-1: Buffer ST -1.0% (Max Risk ~8.5%)**
- **Periode Uji:** 2025-06-13 s/d 2026-12-15 (368 hari bursa)
- **Modal Awal:** Rp 1.000.000.000
- **Alokasi per Saham:** Rp 40.000.000 (IHSG Bullish) / Rp 20.000.000 (IHSG Bearish) · Maks posisi aktif: 25
- **Aturan Entry:** Skor ≥ 86, Risiko SL ≤ -8,0%, Usia Tren 5–40 bar, Limit Beli Maks +1,5% (Anti-FOMO)
- **Aturan Exit & TP:** Auto-SL Intraday (two_day_flip), Trailing SL, TP Parsial 50% (+12% harian / +15% total), Time-Stop 20 bar (< +4%)
- **Biaya Transaksi:** Beli 0.15% + Jual 0.25%

## 2. Kinerja Pertumbuhan Modal
- **Modal Awal:** Rp 1.000.000.000
- **Modal Akhir:** **Rp 1.277.656.475** (termasuk 11 posisi masih terbuka di akhir periode)
- **Total Pertumbuhan Modal:** **+27.77%** (Rp 277.656.475)
- **Rata-rata Pertumbuhan Tahunan (CAGR):** **+17.72% / tahun**
- **Max Drawdown Portofolio (dari puncak ekuitas):** **-7.55%**
- **Puncak Posisi Terbuka Bersamaan:** 25 saham (maks modal terpakai ~Rp 1.000.000.000)

## 3. Statistik Transaksi (Closed Trades)
- **Total Transaksi Selesai:** 486 transaksi (170 profit · 316 rugi)
- **Win Rate:** **34.98%**
- **Profit Factor:** **1.50**
- **Rata-rata Gain saat Profit (Avg Win):** **+15.26%**
- **Rata-rata Loss saat Rugi (Avg Loss):** **-5.34%**
- **Rata-rata Return per Transaksi (Expectancy):** **+1.87%**
- **Maksimal Gain (1 Transaksi):** **+136.34% (RMKE.JK · 2025-08-12 → 2025-10-20)**
- **Maksimal Loss (1 Transaksi):** **-12.85% (ERAA.JK · 2026-09-17 → 2026-10-16)**
- **Rata-rata Lama Hold:** 10.7 hari bursa
- **Order Dibatalkan Anti-FOMO (Gap Up > +1,5%):** 113 kali
- **Order Terlewat karena Kas Tidak Cukup:** 0 kali

## 4. Progres Pertumbuhan Modal per Tahun
| Tahun | Saldo Awal Tahun | Saldo Akhir Tahun | Pertumbuhan | Transaksi Selesai | Win Rate | Net P&L Realized |
|---|---:|---:|---:|---:|---:|---:|
| 2025 | Rp 1.000.000.000 | Rp 1.305.513.134 | **+30.55%** | 229 | 40.2% | Rp 211.679.796 |
| 2026 | Rp 1.305.513.134 | Rp 1.277.656.475 | **-2.13%** | 257 | 30.4% | Rp 62.875.951 |

## 5. Breakdown Berdasarkan Alasan Exit
| Alasan Exit | Jumlah | Porsi | Rata-rata P&L % | Total P&L Rp |
|---|---:|---:|---:|---:|
| AUTO_SL_INTRADAY | 345 | 71.0% | +2.56% | Rp 273.069.236 |
| BEARISH_FLIP | 107 | 22.0% | +0.03% | Rp -6.729.417 |
| TIME_STOP | 34 | 7.0% | +0.67% | Rp 8.215.928 |
