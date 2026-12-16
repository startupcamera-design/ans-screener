# Hasil Simulasi Portofolio SOP ANS Screener

## 1. Parameter Simulasi
- **Mode Stop Loss:** **C4: SL-7 + TP Bertingkat (+5% jual 25%, +10% jual 50% sisa)**
- **Periode Uji:** 2025-06-13 s/d 2026-12-15 (368 hari bursa)
- **Modal Awal:** Rp 1.000.000.000
- **Alokasi per Saham:** Rp 40.000.000 (IHSG Bullish) / Rp 20.000.000 (IHSG Bearish) · Maks posisi aktif: 25
- **Aturan Entry:** Skor ≥ 86, Risiko SL ≤ -8,0%, Usia Tren 5–40 bar, Limit Beli Maks +1,5% (Anti-FOMO)
- **Aturan Exit & TP:** Auto-SL Intraday (two_day_flip), Trailing SL, TP Bertingkat (+5% jual 25% sisa · +10% jual 50% sisa), Time-Stop 20 bar (< +4%)
- **Biaya Transaksi:** Beli 0.15% + Jual 0.25%

## 2. Kinerja Pertumbuhan Modal
- **Modal Awal:** Rp 1.000.000.000
- **Modal Akhir:** **Rp 1.233.366.858** (termasuk 14 posisi masih terbuka di akhir periode)
- **Total Pertumbuhan Modal:** **+23.34%** (Rp 233.366.858)
- **Rata-rata Pertumbuhan Tahunan (CAGR):** **+14.99% / tahun**
- **Max Drawdown Portofolio (dari puncak ekuitas):** **-7.84%**
- **Puncak Posisi Terbuka Bersamaan:** 25 saham (maks modal terpakai ~Rp 1.000.000.000)

## 3. Statistik Transaksi (Closed Trades)
- **Total Transaksi Selesai:** 428 transaksi (185 profit · 243 rugi)
- **Win Rate:** **43.22%**
- **Profit Factor:** **1.47**
- **Rata-rata Gain saat Profit (Avg Win):** **+12.36%**
- **Rata-rata Loss saat Rugi (Avg Loss):** **-6.21%**
- **Rata-rata Return per Transaksi (Expectancy):** **+1.82%**
- **Maksimal Gain (1 Transaksi):** **+97.40% (SRAJ.JK · 2025-06-19 → 2025-11-19)**
- **Maksimal Loss (1 Transaksi):** **-14.28% (ERAA.JK · 2026-09-23 → 2026-10-16)**
- **Rata-rata Lama Hold:** 13.0 hari bursa
- **Order Dibatalkan Anti-FOMO (Gap Up > +1,5%):** 98 kali
- **Order Terlewat karena Kas Tidak Cukup:** 0 kali

## 4. Progres Pertumbuhan Modal per Tahun
| Tahun | Saldo Awal Tahun | Saldo Akhir Tahun | Pertumbuhan | Transaksi Selesai | Win Rate | Net P&L Realized |
|---|---:|---:|---:|---:|---:|---:|
| 2025 | Rp 1.000.000.000 | Rp 1.254.340.021 | **+25.43%** | 193 | 46.1% | Rp 158.613.980 |
| 2026 | Rp 1.254.340.021 | Rp 1.233.366.858 | **-1.67%** | 235 | 40.9% | Rp 69.181.909 |

## 5. Breakdown Berdasarkan Alasan Exit
| Alasan Exit | Jumlah | Porsi | Rata-rata P&L % | Total P&L Rp |
|---|---:|---:|---:|---:|
| AUTO_SL_INTRADAY | 156 | 36.4% | -5.11% | Rp -254.411.485 |
| BEARISH_FLIP | 233 | 54.4% | +6.56% | Rp 468.765.332 |
| TIME_STOP | 39 | 9.1% | +1.16% | Rp 13.442.042 |
