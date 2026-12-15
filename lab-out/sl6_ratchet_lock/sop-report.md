# Hasil Simulasi Portofolio SOP ANS Screener

## 1. Parameter Simulasi
- **Mode Stop Loss:** **SL-6: Hybrid + Ratchet Lock (+6%/+12%/+20%)**
- **Periode Uji:** 2025-06-13 s/d 2026-12-15 (368 hari bursa)
- **Modal Awal:** Rp 1.000.000.000
- **Alokasi per Saham:** Rp 40.000.000 (IHSG Bullish) / Rp 20.000.000 (IHSG Bearish) · Maks posisi aktif: 25
- **Aturan Entry:** Skor ≥ 86, Risiko SL ≤ -8,0%, Usia Tren 5–40 bar, Limit Beli Maks +1,5% (Anti-FOMO)
- **Aturan Exit & TP:** Auto-SL Intraday (two_day_flip), Trailing SL, TP Parsial 50% (+12% harian / +15% total), Time-Stop 20 bar (< +4%)
- **Biaya Transaksi:** Beli 0.15% + Jual 0.25%

## 2. Kinerja Pertumbuhan Modal
- **Modal Awal:** Rp 1.000.000.000
- **Modal Akhir:** **Rp 1.329.768.376** (termasuk 13 posisi masih terbuka di akhir periode)
- **Total Pertumbuhan Modal:** **+32.98%** (Rp 329.768.376)
- **Rata-rata Pertumbuhan Tahunan (CAGR):** **+20.89% / tahun**
- **Max Drawdown Portofolio (dari puncak ekuitas):** **-7.21%**
- **Puncak Posisi Terbuka Bersamaan:** 25 saham (maks modal terpakai ~Rp 1.000.000.000)

## 3. Statistik Transaksi (Closed Trades)
- **Total Transaksi Selesai:** 471 transaksi (171 profit · 300 rugi)
- **Win Rate:** **36.31%**
- **Profit Factor:** **1.60**
- **Rata-rata Gain saat Profit (Avg Win):** **+15.89%**
- **Rata-rata Loss saat Rugi (Avg Loss):** **-5.56%**
- **Rata-rata Return per Transaksi (Expectancy):** **+2.23%**
- **Maksimal Gain (1 Transaksi):** **+145.01% (EURO.JK · 2026-02-24 → 2026-05-06)**
- **Maksimal Loss (1 Transaksi):** **-13.05% (ASPR.JK · 2026-04-16 → 2026-04-17)**
- **Rata-rata Lama Hold:** 11.4 hari bursa
- **Order Dibatalkan Anti-FOMO (Gap Up > +1,5%):** 108 kali
- **Order Terlewat karena Kas Tidak Cukup:** 0 kali

## 4. Progres Pertumbuhan Modal per Tahun
| Tahun | Saldo Awal Tahun | Saldo Akhir Tahun | Pertumbuhan | Transaksi Selesai | Win Rate | Net P&L Realized |
|---|---:|---:|---:|---:|---:|---:|
| 2025 | Rp 1.000.000.000 | Rp 1.326.624.922 | **+32.66%** | 220 | 40.9% | Rp 217.734.530 |
| 2026 | Rp 1.326.624.922 | Rp 1.329.768.376 | **+0.24%** | 251 | 32.3% | Rp 105.302.112 |

## 5. Breakdown Berdasarkan Alasan Exit
| Alasan Exit | Jumlah | Porsi | Rata-rata P&L % | Total P&L Rp |
|---|---:|---:|---:|---:|
| AUTO_SL_INTRADAY | 206 | 43.7% | -1.79% | Rp -119.920.247 |
| BEARISH_FLIP | 233 | 49.5% | +6.05% | Rp 439.055.041 |
| TIME_STOP | 32 | 6.8% | +0.29% | Rp 3.901.849 |
