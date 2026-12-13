# PATCH Fase 4b: masukan dari uji Fase 4

Kumulatif atas patch-fase4. Hasil ujimu: verify dan build hijau, unggah dan `/admin/health` berjalan, ekspor 484 rb baris berhasil. Tiga masukanmu dikerjakan di sini.

## Yang berubah
1. **Rincian temuan tampil di jendela (modal) SEBELUM kamu memutuskan.** Bila ada temuan tinggi, muncul jendela berisi: ticker (klik = grafik di tab baru), tanggal, jenis, harga sebelum → sekarang beserta % perubahan. Temuan peringatan dan info ada di bagian yang bisa dibuka. Tombol **Batal (jangan simpan)** atau **Lanjutkan simpan** (Esc = batal). Belum ada data yang disimpan sampai kamu memilih.
2. **Saham harga rendah tidak lagi salah ditandai.** Perubahan harga sebesar ≤ 3 fraksi diabaikan: Rp 1 → Rp 2 (+100%, satu tick), Rp 2 → Rp 4, Rp 9 → Rp 12 tidak ditandai. Yang tetap ditandai: Rp 8 → Rp 12 (4 tick) dan perubahan besar di harga normal (mis. Rp 50 → Rp 100, mirip split).
3. **Ekspor cadangan dengan rentang waktu** di `/admin/health`: tanggal "Dari" dan "Sampai" (kosong = semua), tombol cepat **30 hari / 90 hari / 1 tahun / Semua**, tombol **"Sejak cadangan terakhir (tanggal)"** (diingat di browser ini setelah setiap ekspor berhasil), dan perkiraan jumlah baris sebelum mengunduh. Nama file memuat rentangnya. Saran rutinitas: ekspor penuh sebulan sekali, lalu "sejak cadangan terakhir" mingguan. Pemulihan: unggah file-file itu lewat `/admin/upload`.

## Cara menerapkan
1. Ekstrak `patch-fase4b.zip` ke akar repo (timpa). Tidak ada migrasi baru.
2. `npm run verify`, `npm run build`, deploy.
3. Uji: unggah salinan CSV dengan satu saham dibuat naik besar dari harga normal (mis. close 1000 → 500) dan satu saham gocap dibuat 1 → 2. Harus muncul modal yang hanya memuat saham pertama; pilih Batal. Lalu coba ekspor dengan "30 hari".

## Satu hal yang masih kuminta (tidak mendesak)
Di log `npm test`-mu, baris **"valuation OK" hilang** sejak runner baru, padahal tesnya lulus (di mesinku tampil). Runner kini memberi tanda ⚠ bila ada tes yang selesai tanpa keluaran. Setelah patch ini, jalankan:
`node --experimental-strip-types --import ./tests/register.mjs tests/valuation.test.ts`
lalu kirim apa yang tercetak (atau bahwa tidak ada) dan keluaran `npm test` bagian valuation.

## Isi paket
`src/lib/quality.ts` (guard fraksi), `tests/quality.test.ts`, `tests/run-all.mjs` (peringatan keluaran kosong), `src/components/UploadClient.tsx` (modal), `src/components/HealthClient.tsx` (ekspor berentang), `README.md`, `MASTERPLAN.md`.
