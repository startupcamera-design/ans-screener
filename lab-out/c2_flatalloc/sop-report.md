# Hasil Simulasi Portofolio SOP ANS Screener

## 1. Parameter Simulasi
- **Mode Stop Loss:** **C2: SL-7 + alokasi 100% juga saat IHSG bearish**
- **Periode Uji:** 2025-06-13 s/d 2026-12-15 (368 hari bursa)
- **Modal Awal:** Rp 1.000.000.000
- **Alokasi per Saham:** Rp 40.000.000 (IHSG Bullish) / Rp 40.000.000 (IHSG Bearish) · Maks posisi aktif: 25
- **Aturan Entry:** Skor ≥ 86, Risiko SL ≤ -8,0%, Usia Tren 5–40 bar, Limit Beli Maks +1,5% (Anti-FOMO)
- **Aturan Exit & TP:** Auto-SL Intraday (two_day_flip), Trailing SL, TP Parsial 50% (+12% harian / +15% total), Time-Stop 20 bar (< +4%)
- **Biaya Transaksi:** Beli 0.15% + Jual 0.25%

## 2. Kinerja Pertumbuhan Modal
- **Modal Awal:** Rp 1.000.000.000
- **Modal Akhir:** **Rp 1.492.321.660** (termasuk 14 posisi masih terbuka di akhir periode)
- **Total Pertumbuhan Modal:** **+49.23%** (Rp 492.321.660)
- **Rata-rata Pertumbuhan Tahunan (CAGR):** **+30.54% / tahun**
- **Max Drawdown Portofolio (dari puncak ekuitas):** **-9.04%**
- **Puncak Posisi Terbuka Bersamaan:** 25 saham (maks modal terpakai ~Rp 1.000.000.000)

## 3. Statistik Transaksi (Closed Trades)
- **Total Transaksi Selesai:** 429 transaksi (158 profit · 271 rugi)
- **Win Rate:** **36.83%**
- **Profit Factor:** **1.80**
- **Rata-rata Gain saat Profit (Avg Win):** **+17.42%**
- **Rata-rata Loss saat Rugi (Avg Loss):** **-5.65%**
- **Rata-rata Return per Transaksi (Expectancy):** **+2.85%**
- **Maksimal Gain (1 Transaksi):** **+130.36% (SRAJ.JK · 2025-06-19 → 2025-11-19)**
- **Maksimal Loss (1 Transaksi):** **-13.05% (ASPR.JK · 2026-04-16 → 2026-04-17)**
- **Rata-rata Lama Hold:** 12.9 hari bursa
- **Order Dibatalkan Anti-FOMO (Gap Up > +1,5%):** 97 kali
- **Order Terlewat karena Kas Tidak Cukup:** 0 kali

## 4. Progres Pertumbuhan Modal per Tahun
| Tahun | Saldo Awal Tahun | Saldo Akhir Tahun | Pertumbuhan | Transaksi Selesai | Win Rate | Net P&L Realized |
|---|---:|---:|---:|---:|---:|---:|
| 2025 | Rp 1.000.000.000 | Rp 1.496.860.716 | **+49.69%** | 197 | 40.1% | Rp 361.215.076 |
| 2026 | Rp 1.496.860.716 | Rp 1.492.321.660 | **-0.30%** | 232 | 34.1% | Rp 127.035.829 |

## 5. Breakdown Berdasarkan Alasan Exit
| Alasan Exit | Jumlah | Porsi | Rata-rata P&L % | Total P&L Rp |
|---|---:|---:|---:|---:|
| AUTO_SL_INTRADAY | 171 | 39.9% | -4.05% | Rp -277.172.335 |
| BEARISH_FLIP | 220 | 51.3% | +8.57% | Rp 754.265.600 |
| TIME_STOP | 38 | 8.9% | +0.74% | Rp 11.157.641 |
