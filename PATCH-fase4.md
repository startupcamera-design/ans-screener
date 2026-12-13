# PATCH Fase 4: Proses Malam dan kesehatan data (bagian utama)

Kumulatif atas patch-fase3. Fase 3 terverifikasi di mesinmu (typecheck, tes, build, CI hijau).
**Perubahan perilaku:** halaman unggah kini memeriksa kualitas data sebelum menyimpan dan menampilkan ringkasan malam di akhir. Penyimpanan dan hitung ulang Supertrend tidak berubah.

## A. Cara menerapkan
1. Ekstrak `patch-fase4.zip` ke akar repo (timpa).
2. **Supabase SQL Editor:** jalankan `supabase/migrations/008_data_quality.sql` (membuat tabel `data_quality_flags` dan view `data_daily_stats`; idempoten).
3. `npm run verify` dan `npm run build`. Typecheck pertama untuk `UploadClient` dan `HealthClient` terjadi di mesinmu (di sandbox hanya sintaksnya yang kuperiksa); **bila ada error, kirim keluarannya.**
4. Deploy (`git push`), pastikan CI hijau.

## B. Uji yang kuminta (urut)
1. **Unggah normal:** login di `/admin/upload`, pilih CSV harian seperti biasa. Perhatikan log: "Memeriksa kualitas data…", lalu hasil, simpan, hitung ulang, dan panel **Ringkasan malam** (tanggal, jumlah ticker, Top Pick, posisi dekat SL, temuan data).
2. **Uji anomali dengan aman:** salin CSV hari ini, ubah **satu baris** agar close-nya separuh dari kemarin (mis. close 1000 → 500, sesuaikan open/high/low agar tetap valid). Unggah salinan itu. Harus muncul temuan **tinggi** (dugaan split) dan jendela konfirmasi. **Pilih "Batal"**: log harus berakhir dengan "Dibatalkan: tidak ada data yang disimpan." Pastikan harga di screener tidak berubah.
3. Buka **`/admin/health`**: kartu, grafik 40 hari, dan daftar temuan. Coba "Tandai selesai".
4. **Ekspor cadangan** (butuh beberapa menit karena data ditarik per 1.000 baris), simpan filenya di luar komputer kerja (mis. cloud). Itu juga file pemulihanmu.
5. Kirim ke aku: hasil langkah 1 (isi ringkasan malam), apakah langkah 2 berjalan sesuai, dan jumlah baris hasil ekspor.

## C. Isi paket
| File | Perubahan |
|---|---|
| `supabase/migrations/008_data_quality.sql` | **baru**: `data_quality_flags` (hanya service_role), view `data_daily_stats` (baca publik, hanya jumlah ticker per tanggal) |
| `src/lib/quality.ts` | **baru**: deteksi akhir pekan, hari terlewat, ticker hilang, lonjakan harga/split + validasi flag |
| `src/lib/pipeline.ts` | **baru**: Top Pick dari baris `screener_latest`, posisi dekat SL, ringkasan malam |
| `src/app/api/quality/route.ts` | **baru**: GET/POST/PATCH temuan (admin saja) |
| `src/components/UploadClient.tsx` | alur bertahap: baca → periksa → konfirmasi → simpan → hitung → ringkasan |
| `src/components/HealthClient.tsx`, `src/app/admin/health/page.tsx` | **baru**: halaman kesehatan data + ekspor cadangan |
| `tests/quality.test.ts` | **baru** (kualitas data + ringkasan malam) |
| `README.md`, `MASTERPLAN.md` | diperbarui |

## D. Cara membaca temuan
- **Tinggi** (meminta konfirmasi): perubahan close > 35% antar hari, atau jumlah ticker turun ≥ 30%.
- **Peringatan:** perubahan close 25–35%, jumlah ticker turun 15–30%, tanggal akhir pekan, ≥ 3 hari kerja terlewat.
- **Info:** 1–2 hari kerja terlewat (sering hanya libur bursa), atau data ≤ tanggal terakhir di database (koreksi/unggah ulang).
- "Mirip split" berarti rasio harganya dekat 1/2, 1/3, 1/4, 1/5, 1/8, 1/10 atau kebalikannya. Saham seperti ini sebaiknya diperiksa manual karena sinyal Supertrend di sekitarnya bisa palsu.

## E. Batasan yang jujur
- Libur bursa tidak diketahui aplikasi, jadi hari terlewat yang sebenarnya libur akan muncul sebagai info/peringatan; abaikan saja.
- Deteksi saham "beku" (harga identik berhari-hari) belum ada (butuh riwayat); dijadwalkan di Fase 8.
- `/api/pipeline` (langkah server pasca-unggah) ditunda ke Fase 5/6 saat langkah-langkahnya ada; urutan unggah → hitung → ringkasan kini berjalan dari halaman unggah.
- Ringkasan malam menghitung Top Pick di browser dari seluruh `screener_latest` (± 1.100 baris, 2 permintaan); Fase 5 memindahkannya ke server.
- Belum diuji terhadap Supabase asli (tidak ada akses jaringan di sini).
