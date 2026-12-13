# PATCH Fase 3: tes, tipe, dan CI

Kumulatif atas patch-fase2. **Tidak ada perubahan perilaku aplikasi.**

## Hasil verifikasi Fase 2 (dari kamu)
`check:schema` lengkap, `npm test` hijau di Windows, `check:security` semua AMAN, blok E: anon hanya SELECT pada tabel pasar dan tanpa hak apa pun pada `portfolio_positions` dan `upload_logs`. Satu catatan kecil: view `screener_latest` masih punya hak `REFERENCES, TRIGGER, TRUNCATE` bawaan (tidak bisa dieksploitasi lewat API dan tidak bermakna untuk view). Dirapikan di patch ini.

## A. Cara menerapkan
1. Ekstrak `patch-fase3.zip` ke akar repo (timpa).
2. **Supabase SQL Editor** (rapikan hak view, aman dan cepat):
   `revoke references, trigger, truncate on public.screener_latest from anon, authenticated, service_role;`
   (003 yang baru sudah memuat ini; tidak perlu dijalankan ulang.)
3. `npm run verify`. Ini menjalankan **typecheck** lalu semua tes.
   - **Typecheck pertama kali di mesinmu mungkin menampilkan error di file UI** (di lingkunganku tipe React/Next tidak tersedia, jadi file UI belum pernah diperiksa tipenya, termasuk perubahan Fase 2). **Kirim keluarannya bila ada**, aku perbaiki.
   - Tes sekarang dijalankan oleh `tests/run-all.mjs` (tanpa peringatan Node). Filter: `npm test -- scoring csv`.
4. `npm run build`, lalu uji manual situs hidup: login di `/portfolio`, tambah/ubah SL/tutup satu posisi uji, buka `/` dan `/stock/BBCA.JK` (ini sisa uji dari Fase 2).
5. `git add -A && git commit -m "Fase 3: tes, typecheck, CI" && git push`, lalu buka tab **Actions** di GitHub. Workflow `CI` harus hijau. Kalau merah, kirim log langkah yang gagal.

## B. Isi paket
| File | Perubahan |
|---|---|
| `tests/scoring.test.ts` | **baru**: sifat skor (batas, monotonisitas, penalti, kelayakan, persentil) |
| `tests/csv.test.ts` | **baru**: kasus tepi ticker (termasuk `COMPOSITE`), tanggal, baris, header BOM, dedupe |
| `tests/run-all.mjs` | **baru**: menjalankan semua `tests/*.test.ts` otomatis, lintas-platform |
| `tsconfig.tools.json` | **baru**: typecheck untuk `tests/`, `scripts/`, `src/lib/` |
| `.github/workflows/ci.yml` | **baru**: `npm ci`, typecheck, tes, build |
| `.nvmrc` | **baru**: Node 22 |
| `package.json` | `test` = runner baru; script `typecheck`, `verify`; `test:golden:update` tanpa peringatan |
| `tests/metrics.test.ts`, `scripts/backtest.ts` | perbaikan 2 kesalahan tipe nyata |
| `src/lib/valuation.ts` | fraksi BEI memakai `getIdxTick` (menghapus salinan ketiga) |
| `supabase/migrations/003_...sql` | hak view hanya SELECT |
| `.gitignore`, `README.md`, `MASTERPLAN.md` | diperbarui |

## C. Yang sengaja belum
- **ESLint:** butuh `npm i -D eslint@8 eslint-config-next@14` di mesinmu (mengubah `package-lock.json`). Setelah itu cukup tambah `.eslintrc.json` berisi `{"extends": "next/core-web-vitals"}`. Aku tidak menambahkannya sekarang karena CI memakai `npm ci` yang gagal bila `package.json` dan lock tidak sinkron.
- **Mengurangi `any`** di `lib/`: ditunda; dikerjakan setelah typecheck pertamamu menunjukkan kondisi nyata.

## D. Batasan yang jujur
- CI belum pernah berjalan di GitHub; langkah build memakai nilai env palsu.
- Typecheck UI belum bisa kujalankan sendiri (lihat A.3).
