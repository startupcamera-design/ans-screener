// Memeriksa bahwa tabel/kolom/view yang dibutuhkan aplikasi ada di Supabase (hanya membaca).
//   npm run check:schema          (membaca NEXT_PUBLIC_SUPABASE_URL & SUPABASE_SERVICE_ROLE_KEY dari .env.local atau environment)
// Untuk pemeriksaan RLS/policy/hak akses, jalankan supabase/diagnostics/check_schema.sql di SQL Editor.
import { createClient } from "@supabase/supabase-js";
import { loadEnv } from "./env";

const REQUIRED: Record<string, string[]> = {
  stocks: ["ticker", "name", "is_active"],
  prices: ["ticker", "date", "open", "high", "low", "close", "volume"],
  supertrend_daily: ["ticker", "date", "atr", "lower", "upper", "trend", "signal", "prs"],
  upload_logs: ["filename", "rows_total", "rows_ok", "rows_failed", "date_min", "date_max"],
  screener_metrics: [
    "ticker", "date", "dist_atr", "rr", "bars_in_trend", "adx", "above_ema50", "higher_low", "retrace",
    "vol_ratio", "ret60", "avg_value20", "atr_pct", "pattern", "pattern_age", "flips60", "er30",
  ],
  portfolio_positions: [
    "id", "ticker", "buy_date", "buy_price", "lots", "sl_installed", "notes", "status", "sell_date", "sell_price", "exit_reason",
  ],
  watchlist: ["ticker", "v_very_under", "v_under", "v_fair", "v_over", "v_very_over"],
  backtest_runs: ["id", "variant_id", "label", "params", "data_from", "data_to", "code_hash", "capital", "trades", "equity", "imported_at"], // migrasi 009
  data_quality_flags: ["id", "ticker", "date", "type", "severity", "message", "detail", "resolved"], // migrasi 008
  data_daily_stats: ["date", "n_tickers"], // migrasi 008
  signal_outcomes: [
    "ticker", "signal_date", "score_version", "variant_id", "rule_version", "status", "skipped_reason", "entry_date", "entry_price", "lots",
    "exit_date", "exit_price", "exit_reason", "pnl_pct", "partial_tp", "holding_bars", "last_date", "last_close", "open_pnl_pct",
    "pending_exit", "active_sl", "mae", "mfe", "r5", "r10", "r20", "signal_score", "signal_close",
  ], // migrasi 006
  daily_scores: [
    "ticker", "date", "score_version", "total", "raw_total", "penalty_mult", "rs", "top_pick", "sl_risk_pct",
    "bars_in_trend", "close", "st_line", "avg_value20", "ihsg_trend",
  ], // migrasi 005
  screener_latest: [
    "ticker", "date", "close", "volume", "change_pct", "trend", "signal", "line", "prs", "atr", "days_since_flip",
    "dist_atr", "rr", "bars_in_trend", "adx", "above_ema50", "higher_low", "retrace", "vol_ratio", "ret60",
    "avg_value20", "atr_pct", "pattern", "pattern_age", "flips60", "er30",
  ],
};

async function main() {
  const env = loadEnv();
  const url = env.NEXT_PUBLIC_SUPABASE_URL;
  const key = env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) {
    console.error("NEXT_PUBLIC_SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY belum diisi (.env.local).");
    process.exit(2);
  }
  const db = createClient(url, key, { auth: { persistSession: false } });
  let bad = 0;
  const isMissingColumn = (e: { code?: string; message: string }) => e.code === "42703" || /column .* does not exist/i.test(e.message);
  const isPermission = (e: { code?: string; message: string }) => e.code === "42501" || /permission denied/i.test(e.message);
  const isMissingRelation = (e: { code?: string; message: string }) =>
    e.code === "42P01" || e.code === "PGRST205" || /does not exist|could not find the table/i.test(e.message);
  for (const [table, cols] of Object.entries(REQUIRED)) {
    const { error } = await db.from(table).select(cols.join(",")).limit(1);
    if (!error) {
      console.log(`OK      ${table} (${cols.length} kolom)`);
      continue;
    }
    bad++;
    if (isMissingColumn(error)) {
      // Tabel ada tetapi kolom kurang: cari yang kurang satu per satu (hanya error "kolom tidak ada" yang dihitung)
      const missing: string[] = [];
      for (const c of cols) {
        const r = await db.from(table).select(c).limit(1);
        if (r.error && isMissingColumn(r.error)) missing.push(c);
      }
      console.log(`GAGAL   ${table}: kolom kurang → ${missing.join(", ") || "(lihat pesan: " + error.message + ")"}`);
    } else if (isPermission(error)) {
      console.log(`GAGAL   ${table}: HAK AKSES [${error.code ?? "?"}] ${error.message}`);
      console.log(`        service_role belum punya hak baca. Jalankan migrasi 003 (menambahkan grant) atau: grant select on public.${table} to service_role;`);
    } else if (isMissingRelation(error)) {
      console.log(`GAGAL   ${table}: tabel/view belum ada [${error.code ?? "?"}] ${error.message}`);
    } else {
      console.log(`GAGAL   ${table}: [${error.code ?? "?"}] ${error.message}`);
    }
  }
  console.log(bad === 0 ? "\nSkema lengkap." : `\n${bad} tabel/view bermasalah. Lihat pesan di atas; migrasi 003 menambahkan grant service_role yang dibutuhkan.`);
  process.exit(bad === 0 ? 0 : 1);
}

// Jalankan hanya bila dieksekusi langsung (bukan saat diimpor oleh tes)
if (process.argv[1] && /check-schema\.ts$/.test(process.argv[1])) void main();
