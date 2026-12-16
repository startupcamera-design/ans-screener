# PATCH Fase 7: performa transaksi nyata

**Sudah mencakup patch-fase6c** (perbaikan `withRetry` + tab Pola); terapkan hanya zip ini. Tidak ada migrasi baru.

## Konfirmasi dan pembacaan hasil Lab-mu
- Grafik saham sudah langsung muncul: perbaikan berhasil.
- Dari kurva dan peta kuartal: **seluruh keuntungan berasal dari 2025-Q3 (+22,9%) dan Q4 (+16,1%)** untuk SL-7 (majemuk +42,7%). Sepanjang 2026 sampai 15 Des hasilnya **+0,2%**; ekuitas hampir datar sekitar 11 bulan. Pola kuartalnya hampir sama di semua varian, jadi yang menentukan adalah kondisi pasar dan sinyal, bukan aturan keluar. C2 hanya unggul di satu kuartal (2025-Q3). Detail di `docs/EXPERIMENTS.md`.
- Karena data hanya memuat **satu** peralihan rezim (bull kuat → datar), jangan menambah filter yang dilatih dari data itu (mis. breadth): terlalu mudah kebetulan. Bukti yang bisa dipercaya sekarang hanya dari forward test dan dari transaksi nyatamu.

## Yang baru: `/performance` (admin)
Hasil posisi yang sudah kamu **tutup di Portofolio**, dibandingkan dengan simulasi sinyal yang sama dan backtest:
- Kartu: transaksi tertutup, win rate, expectancy, profit factor, **rata-rata R** (1R = stop keras −8%), total P&L bersih; kurva P&L kumulatif (Rupiah); penilaian terhadap backtest (butuh ≥ 30 transaksi).
- **Disiplin dan biaya eksekusi:** berapa transaksi yang cocok dengan sinyal, rata-rata selisih harga beli vs open simulasi (positif = beli lebih mahal), **selisih hasil nyata − simulasi** (itu harga eksekusi dan disiplin), persentase keluar manual, posisi **tanpa SL** terpasang, dan SL yang lebih jauh dari −8%.
- Rincian menurut alasan keluar dan tabel transaksi lengkap (hasil nyata, skor sinyal, hasil simulasi, selisih, catatan).
- Tanpa tabel atau kolom baru dan tanpa mengubah halaman Portofolio: pencocokan posisi ↔ sinyal dihitung saat tampil (ticker sama, tanggal entry simulasi ≤ 3 hari dari tanggal beli).

## Cara menerapkan
1. Ekstrak `patch-fase7.zip` ke akar repo (timpa).
2. `npm run verify`, `npm run build`, deploy (kirim keluarannya bila ada galat tipe di `PerformanceClient`/`LabClient`).
3. Buka `/performance`. Bila belum ada posisi yang kamu tutup di Portofolio, halaman menampilkan petunjuk; tutup satu posisi (harga jual + alasan keluar) lalu muat ulang.
4. Buka `/lab` → tab **Pola** (belum kulihat hasilnya) dan kirim tangkapannya.

## Isi paket
`src/lib/journal.ts`, `tests/journal.test.ts`, `src/components/PerformanceClient.tsx`, `src/app/performance/page.tsx` · tautan di `LabClient`, `ForwardClient`, `UploadClient` · (dari 6c) `paging.ts`, `supabase-browser.ts`, `tests/paging.test.ts`, `lab.ts`, `tests/lab.test.ts` · `docs/EXPERIMENTS.md`, `docs/CORE.md`, `README.md`, `MASTERPLAN.md`.

## Batasan yang jujur
- Posisi yang dibuka sebelum pencatatan sinyal (sebelum migrasi 005/006) tidak punya simulasi pembanding.
- Biaya aktual broker belum dicatat; dipakai biaya standar 0,15% + 0,25%.
- Portofolio menutup posisi sekaligus (tanpa TP parsial); jika kamu menjual sebagian, hasil di halaman ini tidak mencerminkannya.
- Halaman baru belum bisa kujalankan di browser; tipe diperiksa `npm run verify` di mesinmu.
