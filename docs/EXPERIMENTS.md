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

### C1 `c1_minprice100`: harga minimal Rp 100 (14 Des 2026)
- Hipotesis: median return −0,40% (= biaya) pada banyak kelompok menandakan sinyal pada saham gocap yang hampir tidak bergerak; menyaringnya menaikkan kualitas.
- Perubahan: `entry.minPrice = 100`.
- Hasil: *menunggu backtest dijalankan di data riil (`npm run lab`)*.
- Keputusan: TUNDA.

### C2 `c2_flatalloc`: alokasi 100% saat IHSG bearish (14 Des 2026)
- Hipotesis: Top Pick tampak sama bagusnya di IHSG bullish dan bearish (+4,9% vs +4,7% rata-rata 10 hari), jadi pemotongan 50% belum terbukti berguna.
- Perubahan: `alloc.bearishFactor = 1`. Hanya terlihat di ekuitas portofolio, bukan per transaksi.
- Hasil: *menunggu backtest dijalankan di data riil*.
- Keputusan: TUNDA.

### C3 `c3_wideage`: usia tren 3–60 bar (14 Des 2026)
- Hipotesis: mengukur sensitivitas hasil terhadap batas usia tren 5–40 (apakah batas itu "dataran" atau puncak tajam).
- Perubahan: `entry.ageMin = 3`, `entry.ageMax = 60`.
- Hasil: *menunggu backtest dijalankan di data riil*.
- Keputusan: TUNDA.

### C4 filter breadth pasar (rencana, belum diimplementasikan)
- Hipotesis: tahan entry baru saat persentase saham bullish rendah membantu melewati periode seperti 2026.
- Butuh perhitungan breadth per tanggal di backtest dan forward; dijadwalkan setelah C1–C3 dievaluasi.
