// Menguji dari sisi PENYERANG: apa yang bisa dilakukan kunci publik (anon) terhadap database? (aman: tidak membuat/menghapus data nyata)
//   npm run check:security     (memakai NEXT_PUBLIC_SUPABASE_URL & NEXT_PUBLIC_SUPABASE_ANON_KEY dari .env.local)
// Cara kerja: percobaan ubah/hapus pada baris yang TIDAK ADA. "permission denied" (42501) = ditolak = bagus.
// Bila tidak ada error, berarti hak tulis masih ada (data nyata bisa terkena), karena filter hanya cocok dengan baris palsu.
import { createClient } from "@supabase/supabase-js";
import { loadEnv } from "./env";

type Probe = { table: string; col: string; patch: Record<string, unknown>; filterVal: unknown; mustBeLocked: boolean };
const FAKE = "ZZZ-KEAMANAN-TES";
const ZERO_UUID = "00000000-0000-0000-0000-000000000000";

const PROBES: Probe[] = [
  { table: "portfolio_positions", col: "id", patch: { notes: "x" }, filterVal: ZERO_UUID, mustBeLocked: true },
  { table: "stocks", col: "ticker", patch: { name: "x" }, filterVal: FAKE, mustBeLocked: false },
  { table: "prices", col: "ticker", patch: { volume: 0 }, filterVal: FAKE, mustBeLocked: false },
  { table: "supertrend_daily", col: "ticker", patch: { atr: 0 }, filterVal: FAKE, mustBeLocked: false },
  { table: "screener_metrics", col: "ticker", patch: { adx: 0 }, filterVal: FAKE, mustBeLocked: false },
  { table: "watchlist", col: "ticker", patch: { note: "x" }, filterVal: FAKE, mustBeLocked: false },
  { table: "daily_scores", col: "ticker", patch: { total: 0 }, filterVal: FAKE, mustBeLocked: false },
  { table: "backtest_runs", col: "variant_id", patch: { label: "x" }, filterVal: FAKE, mustBeLocked: true },
  { table: "signal_outcomes", col: "ticker", patch: { status: "x" }, filterVal: FAKE, mustBeLocked: true },
  { table: "data_quality_flags", col: "ticker", patch: { message: "x" }, filterVal: FAKE, mustBeLocked: true },
  { table: "upload_logs", col: "filename", patch: { filename: "x" }, filterVal: FAKE, mustBeLocked: false },
];

const denied = (e: { code?: string; message: string } | null) => !!e && (e.code === "42501" || /permission denied|row-level security/i.test(e.message));

async function main() {
  const env = loadEnv();
  const url = env.NEXT_PUBLIC_SUPABASE_URL;
  const anon = env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !anon) {
    console.error("NEXT_PUBLIC_SUPABASE_URL / NEXT_PUBLIC_SUPABASE_ANON_KEY belum diisi (.env.local).");
    process.exit(2);
  }
  const db = createClient(url, anon, { auth: { persistSession: false } });
  let fail = 0;
  let warn = 0;

  for (const p of PROBES) {
    const upd = await db.from(p.table).update(p.patch).eq(p.col, p.filterVal as any);
    const del = await db.from(p.table).delete().eq(p.col, p.filterVal as any);
    const lockedUpd = denied(upd.error);
    const lockedDel = denied(del.error);
    const unclear = (e: typeof upd.error) => !!e && !denied(e);
    let verdict: string;
    if (lockedUpd && lockedDel) verdict = "AMAN    ubah/hapus ditolak";
    else if (unclear(upd.error) || unclear(del.error)) {
      verdict = `TIDAK PASTI  ${upd.error?.message ?? del.error?.message}`;
      warn++;
    } else if (p.mustBeLocked) {
      verdict = "BAHAYA  anon masih bisa mengubah/menghapus (jalankan 010)";
      fail++;
    } else {
      verdict = "PERIKSA anon masih punya hak tulis (disarankan jalankan 011)";
      warn++;
    }
    console.log(`${p.table.padEnd(22)} ${verdict}`);
  }

  // Pembacaan data pribadi
  const sel = await db.from("portfolio_positions").select("id").limit(1);
  if (sel.error) console.log(`${"portfolio_positions".padEnd(22)} AMAN    baca ditolak`);
  else if ((sel.data ?? []).length > 0) {
    console.log(`${"portfolio_positions".padEnd(22)} BAHAYA  data pribadi bisa dibaca anon`);
    fail++;
  } else console.log(`${"portfolio_positions".padEnd(22)} TIDAK PASTI  baca tidak error tetapi kosong (RLS menyaring atau tabel kosong)`);

  const logs = await db.from("upload_logs").select("filename").limit(1);
  console.log(`${"upload_logs".padEnd(22)} ${logs.error ? "AMAN    baca ditolak" : "PERIKSA anon bisa membaca log unggahan (disarankan 011)"}`);
  if (!logs.error) warn++;

  console.log(fail === 0 ? `\nTidak ada celah kritis.${warn ? ` ${warn} catatan.` : ""}` : `\n${fail} celah kritis!`);
  process.exit(fail === 0 ? 0 : 1);
}

if (process.argv[1] && /check-security\.ts$/.test(process.argv[1])) void main();
