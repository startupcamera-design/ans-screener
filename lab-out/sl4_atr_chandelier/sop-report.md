# Hasil Simulasi Portofolio SOP ANS Screener

## 1. Parameter Simulasi
- **Mode Stop Loss:** **SL-4: Chandelier ATR (2.5x Entry / 3.0x High)**
- **Periode Uji:** 2025-06-13 s/d 2026-12-15 (368 hari bursa)
- **Modal Awal:** Rp 1.000.000.000
- **Alokasi per Saham:** Rp 40.000.000 (IHSG Bullish) / Rp 20.000.000 (IHSG Bearish) · Maks posisi aktif: 25
- **Aturan Entry:** Skor ≥ 86, Risiko SL ≤ -8,0%, Usia Tren 5–40 bar, Limit Beli Maks +1,5% (Anti-FOMO)
- **Aturan Exit & TP:** Auto-SL Intraday (two_day_flip), Trailing SL, TP Parsial 50% (+12% harian / +15% total), Time-Stop 20 bar (< +4%)
- **Biaya Transaksi:** Beli 0.15% + Jual 0.25%

## 2. Kinerja Pertumbuhan Modal
- **Modal Awal:** Rp 1.000.000.000
- **Modal Akhir:** **Rp 1.318.758.638** (termasuk 13 posisi masih terbuka di akhir periode)
- **Total Pertumbuhan Modal:** **+31.88%** (Rp 318.758.638)
- **Rata-rata Pertumbuhan Tahunan (CAGR):** **+20.23% / tahun**
- **Max Drawdown Portofolio (dari puncak ekuitas):** **-7.37%**
- **Puncak Posisi Terbuka Bersamaan:** 25 saham (maks modal terpakai ~Rp 1.000.000.000)

## 3. Statistik Transaksi (Closed Trades)
- **Total Transaksi Selesai:** 452 transaksi (167 profit · 285 rugi)
- **Win Rate:** **36.95%**
- **Profit Factor:** **1.57**
- **Rata-rata Gain saat Profit (Avg Win):** **+16.20%**
- **Rata-rata Loss saat Rugi (Avg Loss):** **-5.85%**
- **Rata-rata Return per Transaksi (Expectancy):** **+2.30%**
- **Maksimal Gain (1 Transaksi):** **+145.01% (EURO.JK · 2026-02-24 → 2026-05-06)**
- **Maksimal Loss (1 Transaksi):** **-13.05% (ASPR.JK · 2026-04-16 → 2026-04-17)**
- **Rata-rata Lama Hold:** 11.9 hari bursa
- **Order Dibatalkan Anti-FOMO (Gap Up > +1,5%):** 107 kali
- **Order Terlewat karena Kas Tidak Cukup:** 0 kali

## 4. Progres Pertumbuhan Modal per Tahun
| Tahun | Saldo Awal Tahun | Saldo Akhir Tahun | Pertumbuhan | Transaksi Selesai | Win Rate | Net P&L Realized |
|---|---:|---:|---:|---:|---:|---:|
| 2025 | Rp 1.000.000.000 | Rp 1.315.299.810 | **+31.53%** | 212 | 41.5% | Rp 213.032.463 |
| 2026 | Rp 1.315.299.810 | Rp 1.318.758.638 | **+0.26%** | 240 | 32.9% | Rp 98.994.442 |

## 5. Breakdown Berdasarkan Alasan Exit
| Alasan Exit | Jumlah | Porsi | Rata-rata P&L % | Total P&L Rp |
|---|---:|---:|---:|---:|
| AUTO_SL_INTRADAY | 193 | 42.7% | +0.51% | Rp -7.567.947 |
| BEARISH_FLIP | 223 | 49.3% | +4.14% | Rp 313.319.083 |
| TIME_STOP | 36 | 8.0% | +0.46% | Rp 6.275.768 |
