# PATCH Fase 0: pembekuan & peta

Hasil: inti terkunci oleh tes golden, dokumen sinkron dengan kode, arsip backtest rapi. **Tidak ada perubahan perilaku aplikasi** (hanya satu default skrip backtest dan satu link navigasi).

## A. Cara menerapkan
1. Ekstrak `patch-fase0.zip` ke akar repo (timpa file yang ada).
2. Jalankan perintah ini di akar repo (memindahkan folder hasil backtest lama; isinya sudah ada di `docs/backtest-archive/` dari zip):
```bash
git rm -r --quiet backtest-out backtest-sop-out backtest-sop-A backtest-sop-B backtest-sl-atr_chandelier backtest-sl-baseline backtest-sl-buf1 backtest-sl-buf15 backtest-sl-early_be6 backtest-sl-eod_hybrid backtest-sl-ratchet_lock backtest-sl-two_day_flip
mkdir -p docs/patches && git mv PATCH.md docs/patches/PATCH-watchlist.md   # sudah terpasang semua
npm test                      # harus hijau
git add -A && git commit -m "Fase 0: golden test, docs/CORE.md, arsip backtest, README sinkron"
git tag baseline-v0           # titik kembali (tugas 0.6)
git push && git push --tags
```
(Tanpa git: hapus folder `backtest-*` secara manual dan pindahkan `PATCH.md` ke `docs/patches/`.)

## B. Isi paket
| File | Perubahan |
|---|---|
| `docs/CORE.md` | **baru**: inti yang dikunci + SOP final SL-7 + hasil acuan |
| `docs/backtest-archive/**` | **baru** (pindahan folder `backtest-*`) + `INDEX.md` ringkasan setelan → hasil → kesimpulan |
| `tests/golden.test.ts`, `tests/golden/core.json`, `tests/golden/sop-sim.json` | **baru**: tes golden (konstanta inti, Supertrend + skor, simulasi SOP 3 mode pada data sintetis) |
| `tests/metrics.test.ts` | skor "ideal" diperbaiki sesuai bobot sekarang (tes ini sebelumnya gagal: 89 ≠ 100). Ini sebagian dari tugas 3.1; sisanya tetap di Fase 3 |
| `package.json` | script `sop`, `sop:node`, `backtest:sop`, `backtest:sop:node`, `test:golden:update`; `npm test` kini juga menjalankan valuation + golden |
| `scripts/backtest-sop.ts` | default `--sl-mode` = `two_day_flip` (SL-7), komentar penggunaan diperbarui |
| `src/lib/supertrend.ts` | hanya komentar (multiplier bawaan 3, aplikasi memakai 1.5) |
| `src/app/layout.tsx` | link navigasi **Portofolio** |
| `README.md` | ditulis ulang: konflik git hilang, Rp 500 juta, bobot terbaru, nama env, daftar halaman |
| `.env.example` | komentar penjelas (nama variabel tidak berubah) |
| `.gitignore` | `/backtest-*/`, `/syn/`, `/synthetic/` |
| `MASTERPLAN.md` | PROGRESS dan HANDOFF diperbarui |

## C. Yang perlu kamu lakukan (2 hal)
1. **Tugas 0.1, verifikasi:** jalankan `npm run backtest:sop -- ./folder-csv-anda --out hasil-fase0` pada data CSV riilmu. Harus menghasilkan **modal akhir Rp 1.392.933.294 dan 420 transaksi** (SL-7). Bila berbeda, kabari di sesi berikutnya beserta angkanya.
2. **Tugas 0.6:** buat tag `baseline-v0` (perintah di atas) atau simpan salinan zip.

## D. Yang kutemukan saat mengerjakan (untuk sesi berikutnya)
- `backtest-sop-A` identik dengan mode baseline (SL-0), jadi bukan SL-7. Dicatat di `INDEX.md`.
- Semua PATCH.md lama sudah terpasang (WatchlistPanel di Screener, level nilai wajar di StockChart, link nav); hanya `package.json` yang tertinggal dan sekarang sudah dibereskan.
- `npm test` perlu Node ≥ 22.6 (memakai `--experimental-strip-types`). Peringatan `MODULE_TYPELESS_PACKAGE_JSON` di keluaran tes tidak berbahaya.
- Aplikasi belum bisa dijalankan penuh di project Supabase baru sebelum migrasi 003 direkonstruksi (Fase 1).
