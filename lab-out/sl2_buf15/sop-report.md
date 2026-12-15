# Hasil Simulasi Portofolio SOP ANS Screener

## 1. Parameter Simulasi
- **Mode Stop Loss:** **SL-2: Buffer ST -1.5% (Max Risk ~9.0%)**
- **Periode Uji:** 2025-06-13 s/d 2026-12-15 (368 hari bursa)
- **Modal Awal:** Rp 1.000.000.000
- **Alokasi per Saham:** Rp 40.000.000 (IHSG Bullish) / Rp 20.000.000 (IHSG Bearish) · Maks posisi aktif: 25
- **Aturan Entry:** Skor ≥ 86, Risiko SL ≤ -8,0%, Usia Tren 5–40 bar, Limit Beli Maks +1,5% (Anti-FOMO)
- **Aturan Exit & TP:** Auto-SL Intraday (two_day_flip), Trailing SL, TP Parsial 50% (+12% harian / +15% total), Time-Stop 20 bar (< +4%)
- **Biaya Transaksi:** Beli 0.15% + Jual 0.25%

## 2. Kinerja Pertumbuhan Modal
- **Modal Awal:** Rp 1.000.000.000
- **Modal Akhir:** **Rp 1.298.167.050** (termasuk 13 posisi masih terbuka di akhir periode)
- **Total Pertumbuhan Modal:** **+29.82%** (Rp 298.167.050)
- **Rata-rata Pertumbuhan Tahunan (CAGR):** **+18.97% / tahun**
- **Max Drawdown Portofolio (dari puncak ekuitas):** **-7.98%**
- **Puncak Posisi Terbuka Bersamaan:** 25 saham (maks modal terpakai ~Rp 1.000.000.000)

## 3. Statistik Transaksi (Closed Trades)
- **Total Transaksi Selesai:** 470 transaksi (169 profit · 301 rugi)
- **Win Rate:** **35.96%**
- **Profit Factor:** **1.54**
- **Rata-rata Gain saat Profit (Avg Win):** **+15.63%**
- **Rata-rata Loss saat Rugi (Avg Loss):** **-5.53%**
- **Rata-rata Return per Transaksi (Expectancy):** **+2.08%**
- **Maksimal Gain (1 Transaksi):** **+136.34% (RMKE.JK · 2025-08-12 → 2025-10-20)**
- **Maksimal Loss (1 Transaksi):** **-12.85% (ERAA.JK · 2026-09-17 → 2026-10-16)**
- **Rata-rata Lama Hold:** 11.2 hari bursa
- **Order Dibatalkan Anti-FOMO (Gap Up > +1,5%):** 114 kali
- **Order Terlewat karena Kas Tidak Cukup:** 0 kali

## 4. Progres Pertumbuhan Modal per Tahun
| Tahun | Saldo Awal Tahun | Saldo Akhir Tahun | Pertumbuhan | Transaksi Selesai | Win Rate | Net P&L Realized |
|---|---:|---:|---:|---:|---:|---:|
| 2025 | Rp 1.000.000.000 | Rp 1.311.183.206 | **+31.12%** | 222 | 40.5% | Rp 217.285.314 |
| 2026 | Rp 1.311.183.206 | Rp 1.298.167.050 | **-0.99%** | 248 | 31.9% | Rp 74.150.002 |

## 5. Breakdown Berdasarkan Alasan Exit
| Alasan Exit | Jumlah | Porsi | Rata-rata P&L % | Total P&L Rp |
|---|---:|---:|---:|---:|
| AUTO_SL_INTRADAY | 302 | 64.3% | +2.98% | Rp 272.094.920 |
| BEARISH_FLIP | 133 | 28.3% | +0.41% | Rp 11.408.515 |
| TIME_STOP | 35 | 7.4% | +0.63% | Rp 7.931.881 |
