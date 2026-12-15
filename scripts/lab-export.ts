// Mengubah keluaran backtest-sop (--dump) menjadi satu berkas backtest-run.json untuk diunggah ke halaman /lab.
//   node --experimental-strip-types --import ./tests/register.mjs scripts/lab-export.ts <folder-keluaran> <variant-id>
// Biasanya dipanggil otomatis oleh scripts/run-lab.ts.
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { MIN_AVG_VALUE, ST_MULT, ST_PERIOD, WEIGHTS } from "../src/lib/config";
import { parseEquityCsv, parseTradesCsv, validateRun, type LabRun } from "../src/lib/lab";
import { SCORE_VERSION } from "../src/lib/sop";
import { getVariant } from "../src/lib/variants";

/** Sidik jari konfigurasi: berubah bila parameter varian atau inti skor berubah (agar hasil lama dan baru tidak tertukar). */
export function configHash(variantId: string): string {
  const v = getVariant(variantId);
  if (!v) throw new Error(`Varian tidak dikenal: ${variantId}`);
  return createHash("sha1")
    .update(JSON.stringify({ params: v.params, scoreVersion: SCORE_VERSION, weights: WEIGHTS, st: [ST_PERIOD, ST_MULT], minValue: MIN_AVG_VALUE }))
    .digest("hex")
    .slice(0, 16);
}

export function exportRun(outDir: string, variantId: string): LabRun {
  const v = getVariant(variantId);
  if (!v) throw new Error(`Varian tidak dikenal: ${variantId}`);
  const trades = parseTradesCsv(readFileSync(join(outDir, "sop-trades.csv"), "utf8"));
  const equity = parseEquityCsv(readFileSync(join(outDir, "sop-equity-curve.csv"), "utf8"));
  if (equity.length < 2) throw new Error("Kurva ekuitas kosong; jalankan backtest-sop dengan --dump");
  const run: LabRun = {
    variantId: v.id, label: v.label, dataFrom: equity[0][0], dataTo: equity[equity.length - 1][0], codeHash: configHash(v.id),
    capital: equity[0][1], params: v.params, trades, equity,
  };
  const chk = validateRun(run);
  if (!chk.ok) throw new Error(`Hasil tidak lolos validasi: ${chk.error}`);
  writeFileSync(join(outDir, "backtest-run.json"), JSON.stringify(run));
  return run;
}

if (process.argv[1] && /lab-export\.ts$/.test(process.argv[1])) {
  const [dir, id] = process.argv.slice(2);
  if (!dir || !id) {
    console.error("Pemakaian: lab-export.ts <folder-keluaran> <variant-id>");
    process.exit(2);
  }
  const r = exportRun(dir, id);
  console.log(`✓ ${join(dir, "backtest-run.json")}: ${r.trades.length} transaksi, ${r.equity.length} titik ekuitas (${r.dataFrom} s/d ${r.dataTo})`);
}
