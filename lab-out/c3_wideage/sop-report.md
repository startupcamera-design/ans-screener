# Hasil Simulasi Portofolio SOP ANS Screener

## 1. Parameter Simulasi
- **Mode Stop Loss:** **C3: SL-7 + usia tren 3–60 bar**
- **Periode Uji:** 2025-06-13 s/d 2026-12-15 (368 hari bursa)
- **Modal Awal:** Rp 1.000.000.000
- **Alokasi per Saham:** Rp 40.000.000 (IHSG Bullish) / Rp 20.000.000 (IHSG Bearish) · Maks posisi aktif: 25
- **Aturan Entry:** Skor ≥ 86, Risiko SL ≤ -8,0%, Usia Tren 3–60 bar, Limit Beli Maks +1,5% (Anti-FOMO)
- **Aturan Exit & TP:** Auto-SL Intraday (two_day_flip), Trailing SL, TP Parsial 50% (+12% harian / +15% total), Time-Stop 20 bar (< +4%)
- **Biaya Transaksi:** Beli 0.15% + Jual 0.25%

## 2. Kinerja Pertumbuhan Modal
- **Modal Awal:** Rp 1.000.000.000
- **Modal Akhir:** **Rp 1.394.891.786** (termasuk 14 posisi masih terbuka di akhir periode)
- **Total Pertumbuhan Modal:** **+39.49%** (Rp 394.891.786)
- **Rata-rata Pertumbuhan Tahunan (CAGR):** **+24.80% / tahun**
- **Max Drawdown Portofolio (dari puncak ekuitas):** **-8.59%**
- **Puncak Posisi Terbuka Bersamaan:** 25 saham (maks modal terpakai ~Rp 1.000.000.000)

## 3. Statistik Transaksi (Closed Trades)
- **Total Transaksi Selesai:** 440 transaksi (161 profit · 279 rugi)
- **Win Rate:** **36.59%**
- **Profit Factor:** **1.74**
- **Rata-rata Gain saat Profit (Avg Win):** **+17.47%**
- **Rata-rata Loss saat Rugi (Avg Loss):** **-5.84%**
- **Rata-rata Return per Transaksi (Expectancy):** **+2.69%**
- **Maksimal Gain (1 Transaksi):** **+130.36% (SRAJ.JK · 2025-06-19 → 2025-11-19)**
- **Maksimal Loss (1 Transaksi):** **-14.28% (ERAA.JK · 2026-09-23 → 2026-10-16)**
- **Rata-rata Lama Hold:** 12.8 hari bursa
- **Order Dibatalkan Anti-FOMO (Gap Up > +1,5%):** 103 kali
- **Order Terlewat karena Kas Tidak Cukup:** 0 kali

## 4. Progres Pertumbuhan Modal per Tahun
| Tahun | Saldo Awal Tahun | Saldo Akhir Tahun | Pertumbuhan | Transaksi Selesai | Win Rate | Net P&L Realized |
|---|---:|---:|---:|---:|---:|---:|
| 2025 | Rp 1.000.000.000 | Rp 1.390.956.181 | **+39.10%** | 201 | 40.3% | Rp 267.660.152 |
| 2026 | Rp 1.390.956.181 | Rp 1.394.891.786 | **+0.28%** | 239 | 33.5% | Rp 121.163.856 |

## 5. Breakdown Berdasarkan Alasan Exit
| Alasan Exit | Jumlah | Porsi | Rata-rata P&L % | Total P&L Rp |
|---|---:|---:|---:|---:|
| AUTO_SL_INTRADAY | 178 | 40.5% | -4.29% | Rp -244.533.465 |
| BEARISH_FLIP | 225 | 51.1% | +8.57% | Rp 628.586.105 |
| TIME_STOP | 37 | 8.4% | +0.49% | Rp 4.771.369 |
