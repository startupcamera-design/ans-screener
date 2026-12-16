# Catatan eksperimen aturan

Setiap eksperimen (varian aturan, perubahan skor, filter baru) dicatat di sini, **termasuk yang ditolak**. Tujuannya menjaga hitungan jujur:
makin banyak hal dicoba pada data yang sama, makin besar peluang menemukan "pola" yang hanya kebetulan.

**Hitungan eksperimen sampai sekarang:** 8 mode stop-loss (SL-0 … SL-7) + 3 challenger awal (C1–C3) = 11 varian pada data 13 Jun 2025 – 23 Nov 2026.

## Format entri
```
### <id varian / ide> (<tanggal>)
- Hipotesis:
- Perubahan dari champion:
- Hasil backtest (ringkas + scorecard):
- Hasil forward (jumlah sinyal berpasangan, selisih):
- Keputusan: ADOPSI | TOLAK | TUNDA, alasan
```

## Entri

### SL-7 two_day_flip (12 Des 2026): dipilih sebagai champion
- Dipilih dari 8 mode SL pada data yang sama (in-sample). Modal akhir, profit factor, dan expectancy tertinggi; selisih terhadap mode lain kecil dibanding ketidakpastian (± 420–520 transaksi).
- Keputusan: ADOPSI sebagai champion, **dengan catatan** harus dikonfirmasi forward test. Lihat `docs/CORE.md` dan `docs/backtest-archive/INDEX.md`.

## Hasil backtest riil pertama (15 Des 2026; data 13 Jun 2025 – 15 Des 2026, ±1.115 saham, modal Rp 1 miliar)

| Varian | Trans. | Win% | Expectancy [95% CI] | PF | Exp. tanpa 3 terbaik | CAGR | Max DD | Kuartal + | Scorecard |
|---|---:|---:|---|---:|---:|---:|---:|---:|---:|
| SL-0 baseline | 537 | 33,1 | +1,91 [0,62; 3,44] | 1,58 | +1,27 | +20,7% | −6,1% | 4/7 | 5/5 |
| SL-1 buffer −1,0% | 486 | 35,0 | +1,87 [0,67; 3,30] | 1,50 | +1,34 | +17,7% | −7,5% | 3/7 | 4/5 |
| SL-2 buffer −1,5% | 470 | 36,0 | +2,08 [0,78; 3,65] | 1,54 | +1,51 | +19,0% | −8,0% | 3/7 | 4/5 |
| SL-3 hybrid + EOD flip | 442 | 37,6 | +2,64 [1,02; 4,55] | 1,66 | +1,96 | +22,1% | −7,2% | 4/7 | 5/5 |
| SL-4 chandelier ATR | 452 | 36,9 | +2,30 [0,93; 3,98] | 1,57 | +1,58 | +20,2% | −7,4% | 3/7 | 4/5 |
| SL-5 early BE +6% | 459 | 34,6 | +2,41 [0,78; 4,10] | 1,64 | +1,75 | +21,6% | −7,7% | 4/7 | 5/5 |
| SL-6 ratchet lock | 471 | 36,3 | +2,23 [0,65; 3,65] | 1,60 | +1,58 | +20,9% | −7,2% | 4/7 | 5/5 |
| **SL-7 champion** | 429 | 36,8 | **+2,85 [1,33; 4,70]** | 1,76 | +2,03 | +24,2% | −7,9% | 4/7 | 5/5 |
| C1 harga min. Rp 100 | 426 | 37,6 | +2,90 [1,24; 4,85] | 1,76 | +2,08 | +24,2% | −8,2% | 3/7 | 4/5 |
| C2 alokasi 100% saat bearish | 429 | 36,8 | +2,85 [1,32; 4,70] | 1,80 | +1,99 | +30,5% | −9,0% | 3/7 | 4/5 |
| C3 usia tren 3–60 | 440 | 36,6 | +2,69 [1,37; 4,70] | 1,74 | +1,89 | +24,8% | −8,6% | 3/7 | 4/5 |

(Angka SL-7 berbeda dari acuan lama di `docs/CORE.md` — 420 transaksi, +3,00%, PF 1,81, CAGR +25,9% — karena data kini 3 minggu lebih panjang: +9 transaksi dengan hasil lebih rendah.)

### Pembacaan jujur
1. **Semua varian saling "≈ champion":** rentang kepercayaan expectancy semuanya tumpang-tindih. Jadi **pemilihan SL-7 di atas SL-0 … SL-6 tidak didukung secara statistik**; selisihnya (expectancy 1,9–2,9, CAGR 18–24%) berada di dalam kebisingan dengan ±430–540 transaksi.
2. **Yang terbukti kuat adalah keunggulan sinyalnya, bukan mode keluarnya:** batas bawah CI expectancy positif pada kedelapan mode keluar (0,62 sampai 1,33). Artinya sistem (skor ≥ 86 + aturan entry) memberi keunggulan in-sample di semua cara keluar yang diuji; cara keluar hanya mengubah detail.
3. **Konsistensi antar waktu lemah:** SL-7 hanya positif di 4 dari 7 kuartal (lulus kriteria "≥ separuh" tipis: ceil(7/2) = 4). Ini sejalan dengan 2026 yang datar (+0,84% sampai akhir Nov di backtest sebelumnya).
4. **Rasio return/drawdown (Calmar) hampir sama:** SL-0 3,39 · SL-7 3,06 · SL-3 3,07 · C2 3,39. SL-0 (paling sederhana) setara risk-adjusted walau CAGR lebih rendah.

### Pembacaan kurva ekuitas dan peta kuartal (16 Des 2026)
Return per kuartal SL-7: 2025-Q2 −3,2 (parsial, 2,5 minggu) · **Q3 +22,9 · Q4 +16,1** · 2026-Q1 +0,0 · Q2 −1,0 · Q3 +4,6 · Q4 −3,2 (parsial, 2,5 bulan). Majemuk: H2 2025 = **+42,7%**; 2026 sampai 15 Des = **+0,2%**; total +38,5%.
1. **Seluruh keuntungan berasal dari dua kuartal (2025-Q3 dan Q4).** Selama ±11 bulan terakhir ekuitas hampir datar (dua puncak, Jan–Feb dan Sep 2026, masing-masing diikuti penurunan).
2. **Pola kuartal hampir identik di semua varian** (negatif di 2025-Q2, 2026-Q2, 2026-Q4; positif di 2026-Q3). Jadi hasil didominasi kondisi pasar/sinyal, bukan aturan keluar; tidak ada varian yang "menyelamatkan" 2026.
3. **C2 hanya menang di 2025-Q3** (+33,5 vs +22,9); di 2026 majemuknya −0,2% vs SL-7 +0,2%, dan lebih dalam di kuartal lemah (Q4 −4,3 vs −3,2). Keunggulan CAGR-nya berasal dari satu kuartal: bukti terlalu tipis untuk mengubah pemangkasan alokasi.
4. **Hanya ada satu peralihan rezim (bull kuat → datar)** dalam data. Filter apa pun (mis. C4 breadth) yang dipilih untuk memisahkan keduanya hanya punya satu contoh untuk "belajar": risiko overfitting tinggi. Bukti yang bisa dipercaya hanya dari forward test.

### C1 `c1_minprice100`: harga minimal Rp 100 (15 Des 2026)
- Hasil: hanya **3 transaksi** terpengaruh (429 → 426); expectancy +2,90 vs +2,85, PF identik, kuartal positif turun 4 → 3.
- Keputusan: **TOLAK** (efek nihil). Hipotesis "median −0,40% berasal dari saham gocap" tidak berlaku pada Top Pick: filter skor ≥ 86 dan likuiditas Rp 500 juta sudah menyingkirkannya. Pengamatan median −0,40% di audit lama berasal dari kelompok sinyal yang lebih luas.

### C2 `c2_flatalloc`: alokasi 100% saat IHSG bearish (15 Des 2026)
- Hasil: per transaksi identik; di portofolio **CAGR +30,5% vs +24,2%**, tetapi **drawdown −9,0% vs −7,9%** dan kuartal positif turun 4 → 3 (kuartal bearish merugi lebih dalam). Calmar 3,39 vs 3,06.
- Pembacaan: pemangkasan 50% saat bearish **melindungi, dengan biaya return**; bukan kesalahan yang jelas dan bukan keuntungan gratis. Di data ini tidak cukup bukti untuk mengubahnya.
- Keputusan: **TUNDA** (tetap champion saat ini). Perlu analisis per rezim (berapa kuartal bearish, seberapa dalam) dan replay portofolio forward (6B.9) sebelum memutuskan.

### C3 `c3_wideage`: usia tren 3–60 bar (15 Des 2026)
- Hasil: +11 transaksi (440), expectancy +2,69 (sedikit turun), PF 1,74, CAGR +24,8%, kuartal positif 3/7.
- Pembacaan: melebarkan batas usia hampir tidak mengubah hasil → **batas 5–40 bukan puncak tajam (cenderung dataran)**; ini bukti ketahanan, bukan alasan mengganti.
- Keputusan: **TOLAK** sebagai perbaikan; dicatat sebagai uji sensitivitas yang lulus.

### C4 filter breadth pasar (rencana, belum diimplementasikan)
- Hipotesis: tahan entry baru saat persentase saham bullish rendah membantu melewati periode seperti 2026 (kuartal negatif).
- Butuh perhitungan breadth per tanggal di backtest dan forward; kandidat berikutnya karena konsistensi antar kuartal adalah kelemahan utama saat ini.
