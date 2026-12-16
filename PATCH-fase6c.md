# PATCH Fase 6C: perbaikan galat build + tab Pola di Lab

Paket ini **sudah mencakup** `patch-fase6b-fix.zip` (tidak perlu menerapkan keduanya).

## 1. Galat `withRetry` saat `npm run verify` / `npm run build`
`StockChart.tsx` (dari patch 6B) memakai `withRetry` dari `@/lib/supabase-browser`, tetapi di repo-mu file `supabase-browser.ts` masih versi lama karena **kode dari patch 5b belum terpasang** (kamu menjalankan migrasi 012-nya, tetapi berkas kodenya tidak). Patch ini memuat tiga berkas yang kurang: `src/lib/paging.ts`, `src/lib/supabase-browser.ts`, `tests/paging.test.ts`.
Pelajaran: patch kumulatif hanya berisi berkas yang berubah di tiap langkah, jadi harus diterapkan berurutan. Bila ada galat "tidak mengekspor" lagi, kabari berkas mana yang disebut.

## 2. Tab **Pola** di `/lab` (pemantau perubahan pola)
Jawaban atas kelemahan utama yang terlihat di hasil Labmu: **konsistensi antar kuartal** (SL-7 hanya positif di 4 dari 7 kuartal).
- **Status** HIJAU / KUNING / MERAH dari expectancy bergulir 40 transaksi terakhir terhadap rata-rata backtest dan batas bawah rentang kepercayaan:
  MERAH = expectancy < 0 **dan** profit factor < 1; KUNING = di bawah batas bawah CI backtest; HIJAU = selain itu. Ambang ini usulan awal dan hanya **panduan**: pada sistem dengan win rate ±37%, periode datar selama beberapa bulan itu wajar.
- **Grafik** expectancy bergulir (abu-abu = backtest, hijau = forward yang selesai setelah akhir data backtest) dengan garis rata-rata dan batas bawah CI.
- **Diagnosis per kuartal:** transaksi, win rate, expectancy, PF, porsi keluar SL / flip / time-stop, porsi TP parsial, hari pegang, skor rata-rata, porsi entry saat IHSG bullish. Dipakai untuk bertanya "apa yang berubah saat hasil melemah?" (mis. SL naik dan TP parsial turun = tren gagal lanjut/whipsaw).
- **Hasil per rezim IHSG** (bullish vs bearish saat entry): menjawab apakah pemangkasan alokasi saat bearish (C2) berguna.

## Cara menerapkan
1. Ekstrak `patch-fase6c.zip` ke akar repo (timpa).
2. `npm run verify` lalu `npm run build` (keduanya harus lulus; bila ada galat tipe di `LabClient`, kirim keluarannya). Deploy.
3. Buka `/lab` → tab **Pola**. Kirim ke aku tangkapan layar tab Pola, **peta return per kuartal** dan **kurva pertumbuhan modal** di tab Backtest (belum kulihat), supaya kita bisa membaca bersama kuartal mana yang negatif dan kenapa.

## Catatan hasil Lab-mu (ringkas; detail di `docs/EXPERIMENTS.md`)
- Semua varian saling "≈ champion": **pemilihan SL-7 di atas mode keluar lain tidak signifikan secara statistik**. Yang kuat adalah keunggulan sinyal (batas bawah CI expectancy positif di semua mode keluar).
- **C1** (harga min Rp 100): hanya 3 transaksi terpengaruh → ditolak (efek nihil). **C3** (usia 3–60): hampir sama → batas usia 5–40 adalah dataran (bukti ketahanan). **C2** (alokasi 100% saat bearish): CAGR +30,5% tetapi drawdown −9,0% dan kuartal positif turun → ditunda; bukan keuntungan gratis.
- Angka SL-7 kini 429 transaksi, expectancy +2,85% [1,33; 4,70], PF 1,76, CAGR +24,2% (data sampai 15 Des; acuan lama di CORE berlaku untuk data sampai 23 Nov).

## Isi paket
`src/lib/paging.ts`, `src/lib/supabase-browser.ts`, `tests/paging.test.ts` (perbaikan galat) · `src/lib/lab.ts`, `src/components/LabClient.tsx`, `tests/lab.test.ts` (tab Pola) · `docs/EXPERIMENTS.md`, `docs/CORE.md`, `README.md`, `MASTERPLAN.md`.

## Batasan yang jujur
- Tab Pola belum bisa kujalankan di browser; tipenya diperiksa `npm run verify` di mesinmu.
- Forward belum menyimpan rezim IHSG per transaksi, jadi tabel rezim memakai backtest saja.
- Dengan sampel sekitar 40 transaksi, expectancy bergulir sangat berisik; status KUNING bisa muncul sebentar lalu pulih. Jangan mengubah aturan hanya karena satu titik.
