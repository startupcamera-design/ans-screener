# Hasil Simulasi Portofolio SOP ANS Screener

## 1. Parameter Simulasi
- **Mode Stop Loss:** **C1: SL-7 + harga minimal Rp 100**
- **Periode Uji:** 2025-06-13 s/d 2026-12-15 (368 hari bursa)
- **Modal Awal:** Rp 1.000.000.000
- **Alokasi per Saham:** Rp 40.000.000 (IHSG Bullish) / Rp 20.000.000 (IHSG Bearish) · Maks posisi aktif: 25
- **Aturan Entry:** Skor ≥ 86, Risiko SL ≤ -8,0%, Usia Tren 5–40 bar, Limit Beli Maks +1,5% (Anti-FOMO), Harga ≥ Rp 100
- **Aturan Exit & TP:** Auto-SL Intraday (two_day_flip), Trailing SL, TP Parsial 50% (+12% harian / +15% total), Time-Stop 20 bar (< +4%)
- **Biaya Transaksi:** Beli 0.15% + Jual 0.25%

## 2. Kinerja Pertumbuhan Modal
- **Modal Awal:** Rp 1.000.000.000
- **Modal Akhir:** **Rp 1.384.165.362** (termasuk 14 posisi masih terbuka di akhir periode)
- **Total Pertumbuhan Modal:** **+38.42%** (Rp 384.165.362)
- **Rata-rata Pertumbuhan Tahunan (CAGR):** **+24.16% / tahun**
- **Max Drawdown Portofolio (dari puncak ekuitas):** **-8.23%**
- **Puncak Posisi Terbuka Bersamaan:** 25 saham (maks modal terpakai ~Rp 1.000.000.000)

## 3. Statistik Transaksi (Closed Trades)
- **Total Transaksi Selesai:** 426 transaksi (160 profit · 266 rugi)
- **Win Rate:** **37.56%**
- **Profit Factor:** **1.76**
- **Rata-rata Gain saat Profit (Avg Win):** **+17.19%**
- **Rata-rata Loss saat Rugi (Avg Loss):** **-5.69%**
- **Rata-rata Return per Transaksi (Expectancy):** **+2.91%**
- **Maksimal Gain (1 Transaksi):** **+130.36% (SRAJ.JK · 2025-06-19 → 2025-11-19)**
- **Maksimal Loss (1 Transaksi):** **-13.05% (ASPR.JK · 2026-04-16 → 2026-04-17)**
- **Rata-rata Lama Hold:** 13.0 hari bursa
- **Order Dibatalkan Anti-FOMO (Gap Up > +1,5%):** 104 kali
- **Order Terlewat karena Kas Tidak Cukup:** 0 kali

## 4. Progres Pertumbuhan Modal per Tahun
| Tahun | Saldo Awal Tahun | Saldo Akhir Tahun | Pertumbuhan | Transaksi Selesai | Win Rate | Net P&L Realized |
|---|---:|---:|---:|---:|---:|---:|
| 2025 | Rp 1.000.000.000 | Rp 1.382.070.660 | **+38.21%** | 189 | 39.7% | Rp 244.744.666 |
| 2026 | Rp 1.382.070.660 | Rp 1.384.165.362 | **+0.15%** | 237 | 35.9% | Rp 133.352.918 |

## 5. Breakdown Berdasarkan Alasan Exit
| Alasan Exit | Jumlah | Porsi | Rata-rata P&L % | Total P&L Rp |
|---|---:|---:|---:|---:|
| AUTO_SL_INTRADAY | 169 | 39.7% | -4.27% | Rp -237.896.209 |
| BEARISH_FLIP | 218 | 51.2% | +8.85% | Rp 607.255.662 |
| TIME_STOP | 39 | 9.2% | +0.76% | Rp 8.738.131 |
