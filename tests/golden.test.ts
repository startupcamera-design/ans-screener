// Tes "golden": mengunci INTI screener (lihat docs/CORE.md). Gagal bila ada perubahan keluaran yang tidak disengaja.
//   - konstanta inti (Supertrend, likuiditas, bobot)
//   - keluaran Supertrend, metrik, dan skor pada data referensi tests/ref.json
//   - simulasi SOP (baseline, eod_hybrid, two_day_flip) pada data sintetis deterministik
// Bila perubahan memang disengaja (lewat Gerbang Adopsi / catatan di MASTERPLAN):
//   npm run test:golden:update   (= menjalankan tes ini dengan flag --update), lalu commit tests/golden/*.json bersama alasan perubahannya.
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { INDEX_TICKER, MIN_AVG_VALUE, ST_MULT, ST_PERIOD, WEIGHTS } from "../src/lib/config.ts";
import { computeMetrics, type VBar } from "../src/lib/metrics.ts";
import { scoreMetrics } from "../src/lib/scoring.ts";
import { supertrend } from "../src/lib/supertrend.ts";

const UPDATE = process.argv.includes("--update") || process.env.UPDATE_GOLDEN === "1";
const ROOT = fileURLToPath(new URL("..", import.meta.url));
const GOLDEN_DIR = join(ROOT, "tests", "golden");
mkdirSync(GOLDEN_DIR, { recursive: true });

const r4 = (x: number | null | undefined) => (x === null || x === undefined ? null : Math.round(x * 1e4) / 1e4);

function check(name: string, actual: unknown) {
  const file = join(GOLDEN_DIR, name);
  const text = JSON.stringify(actual, null, 1) + "\n";
  if (UPDATE) {
    writeFileSync(file, text);
    console.log(`golden diperbarui: tests/golden/${name}`);
    return;
  }
  if (!existsSync(file)) assert.fail(`Golden ${name} belum ada. Jalankan: npm run test:golden:update`);
  assert.deepStrictEqual(JSON.parse(text), JSON.parse(readFileSync(file, "utf8")), `Golden ${name} berubah (inti screener terpengaruh).`);
}

// ---- 1) Konstanta inti: harus persis sama dengan docs/CORE.md
assert.equal(ST_PERIOD, 10);
assert.equal(ST_MULT, 1.5);
assert.equal(INDEX_TICKER, "COMPOSITE.JK");
assert.equal(MIN_AVG_VALUE, 500_000_000);
assert.deepStrictEqual({ ...WEIGHTS }, {
  proximity: 18, rr: 0, trendQuality: 28, trendAge: 20, pullback: 16, volume: 18, candle: 0, relStrength: 0,
});
console.log("inti: konstanta OK");

// ---- 2) Supertrend + metrik + skor pada data referensi
const ref = JSON.parse(readFileSync(join(ROOT, "tests", "ref.json"), "utf8"));
const bars: VBar[] = ref.bars.map((b: any, i: number) => ({ ...b, volume: 1_000_000 + (i % 7) * 100_000 }));
const st = supertrend(bars, ST_PERIOD, ST_MULT);

const stGolden = {
  n: st.length,
  buys: st.filter((p) => p.signal === "BUY").length,
  sells: st.filter((p) => p.signal === "SELL").length,
  samples: st.filter((_, i) => i % 10 === 0).map((p) => ({ d: p.date, t: p.trend, up: r4(p.up), dn: r4(p.dn), atr: r4(p.atr), s: p.signal })),
};

const scoreGolden: unknown[] = [];
for (let e = 100; e < bars.length; e += 7) {
  const m = computeMetrics(bars, st, e)!;
  const s = scoreMetrics(m, 0.5);
  scoreGolden.push({
    e,
    trend: m.trend,
    distAtr: r4(m.distAtr),
    barsInTrend: m.barsInTrend,
    adx: r4(m.adx),
    flips60: m.flips60 ?? null,
    er30: r4(m.er30 ?? null),
    eligible: s.eligible,
    total: s.total,
    rawTotal: s.rawTotal,
    penaltyMultiplier: s.penaltyMultiplier,
    parts: s.parts.map((p) => [p.key, r4(p.fraction)]),
  });
}
check("core.json", { supertrend: stGolden, scores: scoreGolden });
console.log(`inti: Supertrend + skor OK (${scoreGolden.length} titik)`);

// ---- 3) Simulasi SOP pada data sintetis (deterministik)
const work = mkdtempSync(join(tmpdir(), "ans-golden-"));
try {
  const csvDir = join(work, "syn");
  // stderr ditampilkan bila gagal (sebelumnya disembunyikan sehingga penyebab di Windows tidak terlihat)
  const run = (args: string[]) => {
    try {
      execFileSync(process.execPath, args, { stdio: ["ignore", "ignore", "pipe"], cwd: ROOT });
    } catch (e: any) {
      assert.fail(`Subproses gagal: node ${args.join(" ")}\n${e?.stderr?.toString() ?? e?.message ?? e}`);
    }
  };
  run([join(ROOT, "tests", "gen-synthetic.mjs"), csvDir, "80", "400"]);
  const sim: Record<string, unknown> = {};
  for (const mode of ["baseline", "buf1", "buf15", "eod_hybrid", "atr_chandelier", "early_be6", "ratchet_lock", "two_day_flip"]) {
    const out = join(work, "out-" + mode);
    // --import HARUS berupa URL file:// (di Windows path "C:\\..." ditolak oleh Node sebagai skema "c:")
    run([
      "--experimental-strip-types",
      "--import",
      pathToFileURL(join(ROOT, "tests", "register.mjs")).href,
      join(ROOT, "scripts", "backtest-sop.ts"),
      csvDir, "--sl-mode", mode, "--out", out, "--dump",
    ]);
    const report = readFileSync(join(out, "sop-report.md"), "utf8");
    const pick = (re: RegExp) => (report.match(re)?.[1] ?? "?").replace(/\*/g, "").trim();
    const sha = (f: string) => createHash("sha256").update(readFileSync(join(out, f))).digest("hex").slice(0, 16);
    sim[mode] = {
      modalAkhir: pick(/Modal Akhir:\*\* (.*?) \(/),
      transaksi: pick(/Total Transaksi Selesai:\*\* (.*?) \(/),
      winRate: pick(/Win Rate:\*\* (.*)/),
      profitFactor: pick(/Profit Factor:\*\* (.*)/),
      maxDrawdown: pick(/Max Drawdown.*?\*\* (.*)/),
      tradesSha: sha("sop-trades.csv"),
      equitySha: sha("sop-equity-curve.csv"),
    };
  }
  check("sop-sim.json", sim);
  console.log("inti: simulasi SOP (8 mode) OK");
} finally {
  rmSync(work, { recursive: true, force: true });
}
console.log("golden OK");
