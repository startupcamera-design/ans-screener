// Lab Strategi (src/lib/lab.ts): statistik identik dengan laporan backtest, bootstrap, kuartal, scorecard, validasi impor.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import {
  bootstrapCI, ciOverlap, parseEquityCsv, parseTradesCsv, quarterKey, runMetrics, scorecard, validateRun, type LabRun, type LabTrade,
} from "../src/lib/lab.ts";

const near = (a: number | null, b: number, tol: number, msg = "") => assert.ok(a !== null && Math.abs(a - b) <= tol, `${msg} ${a} vs ${b}`);

/* ---- kuartal */
assert.equal(quarterKey("2026-01-15"), "2026-Q1");
assert.equal(quarterKey("2026-03-31"), "2026-Q1");
assert.equal(quarterKey("2026-04-01"), "2026-Q2");
assert.equal(quarterKey("2026-12-31"), "2026-Q4");

/* ---- metrik pada data tangan */
const T = (pnlPct: number, pnlRp = pnlPct * 100_000, i = 0): LabTrade => ({
  ticker: `T${i}.JK`, buyDate: "2026-01-05", sellDate: "2026-01-20", pnlPct, pnlRp, investedRp: 40_000_000, holdBars: 5,
  reason: "BEARISH_FLIP", partialTp: false, entryScore: 90, ihsgBullish: true,
});
const trades = [50, 20, 10, -5, -5, -5, -5, 8, -5, -5].map((p, i) => T(p, undefined, i)); // 10 transaksi
const eq: [string, number][] = [
  ["2026-01-02", 1000], ["2026-02-02", 1100], ["2026-03-31", 1210], // Q1: +21%
  ["2026-04-30", 1089], ["2026-06-30", 1089 * 0.9 ],             // Q2: 1089*0.9=980.1 → −19,0%
  ["2026-07-15", 1000],                                          // Q3: +2,03%
];
const run: LabRun = { variantId: "x", label: "x", dataFrom: "2026-01-02", dataTo: "2026-07-15", codeHash: "abcdef12", capital: 1000, params: null, trades, equity: eq };
const m = runMetrics(run, 200);
assert.equal(m.n, 10);
near(m.winRate, 40, 1e-9);
near(m.expectancy, (50 + 20 + 10 - 5 * 6 + 8) / 10, 1e-9); // 5,8
near(m.avgWin, (50 + 20 + 10 + 8) / 4, 1e-9);
near(m.avgLoss, -5, 1e-9);
near(m.profitFactor, 88 / 30, 1e-9); // Rp sebanding dengan % (pnlRp = pct × 100.000)
near(m.expectancyEx3, (8 - 30) / 7, 1e-9); // tanpa 50, 20, 10: sisa 8 dan enam kali −5
near(m.expectancyEx5, -5, 1e-9); // tanpa 50, 20, 10, 8 dan satu −5: sisa lima kali −5
near(m.best, 50, 0);
near(m.worst, -5, 0);
near(m.totalReturnPct, 0, 1e-9); // 1000 → 1000
assert.deepEqual(m.quarters.map((q) => q.key), ["2026-Q1", "2026-Q2", "2026-Q3"]);
near(m.quarters[0].retPct, 21, 1e-9);
near(m.quarters[1].retPct, (980.1 / 1210 - 1) * 100, 1e-9);
near(m.quarters[2].retPct, (1000 / 980.1 - 1) * 100, 1e-9);
assert.equal(m.posQuarters, 2);
near(m.maxDdPct, -19, 1e-9); // puncak 1210 → 980,1
assert.equal(runMetrics({ ...run, trades: [] }, 50).winRate, null);

/* ---- bootstrap: deterministik, mencakup rata-rata, mengecil bila sampel besar */
const big: LabTrade[] = Array.from({ length: 400 }, (_, i) => T(i % 3 === 0 ? 12 : -4, undefined, i)); // rata-rata (12 − 8)/3 = 1,333
const c1 = bootstrapCI(big, 500);
const c2 = bootstrapCI(big, 500);
assert.deepEqual(c1, c2); // seed tetap
assert.ok(c1.expectancy![0] < 1.3333 && 1.3333 < c1.expectancy![1]);
assert.ok(c1.profitFactor![0] < 1.5 && 1.5 < c1.profitFactor![1]); // PF = 12/(2×4) = 1,5
const small = bootstrapCI(big.slice(0, 30), 500);
assert.ok(small.expectancy![1] - small.expectancy![0] > c1.expectancy![1] - c1.expectancy![0]); // sampel kecil → rentang lebih lebar
assert.deepEqual(bootstrapCI(big.slice(0, 5)), { expectancy: null, profitFactor: null });
assert.equal(ciOverlap([1, 3], [2, 4]), true);
assert.equal(ciOverlap([1, 2], [3, 4]), false);
assert.equal(ciOverlap(null, [3, 4]), true);

/* ---- scorecard */
const mk = (over: Partial<ReturnType<typeof runMetrics>>) => ({ ...m, ...over });
let sc = scorecard(mk({ n: 420, expectancyEx3: 1.2, profitFactorEx3: 1.5, posQuarters: 4, quarters: new Array(6).fill({ key: "x", retPct: 1 }), maxDdPct: -7.9, expectancyCI: [0.5, 5] }));
assert.deepEqual(sc.map((c) => c.pass), [true, true, true, true, true]);
sc = scorecard(mk({ n: 299 })); assert.equal(sc.find((c) => c.key === "n")!.pass, false);
sc = scorecard(mk({ expectancyEx3: -0.1 })); assert.equal(sc.find((c) => c.key === "ex3")!.pass, false);
sc = scorecard(mk({ profitFactorEx3: 1.2 })); assert.equal(sc.find((c) => c.key === "ex3")!.pass, false); // harus > 1,2
sc = scorecard(mk({ posQuarters: 2, quarters: new Array(5).fill({ key: "x", retPct: 1 }) })); assert.equal(sc.find((c) => c.key === "quarters")!.pass, false); // 2 dari 5 < 3
sc = scorecard(mk({ posQuarters: 3, quarters: new Array(5).fill({ key: "x", retPct: 1 }) })); assert.equal(sc.find((c) => c.key === "quarters")!.pass, true);
sc = scorecard(mk({ maxDdPct: -10.01 })); assert.equal(sc.find((c) => c.key === "dd")!.pass, false);
sc = scorecard(mk({ expectancyCI: [-0.2, 4] })); assert.equal(sc.find((c) => c.key === "ci")!.pass, false);
sc = scorecard(mk({ expectancyCI: null })); assert.equal(sc.find((c) => c.key === "ci")!.pass, false);

/* ---- validasi impor */
const good = { variantId: "sl7_two_day_flip", label: "SL-7", dataFrom: "2025-06-13", dataTo: "2026-11-23", codeHash: "deadbeef01", capital: 1e9, params: {}, trades: [{ ...T(5), pnlPct: 5 }], equity: [["2025-06-13", 1e9], ["2025-06-14", 1.01e9]] };
assert.equal(validateRun(good).ok, true);
for (const bad of [
  null, 5, {}, { ...good, variantId: "bad id;--" }, { ...good, label: "x".repeat(201) }, { ...good, dataFrom: "2027-01-01" }, { ...good, codeHash: "zz" },
  { ...good, capital: 0 }, { ...good, trades: "x" }, { ...good, trades: [{ ticker: "A" }] }, { ...good, equity: [["2025-06-13", 1e9]] },
  { ...good, equity: [["2025-06-13", 1e9], ["bukan-tanggal", 5]] }, { ...good, trades: new Array(5001).fill(good.trades[0]) },
]) assert.equal(validateRun(bad).ok, false, JSON.stringify(bad)?.slice(0, 60));
console.log("lab (statistik) OK");

/* ---- paritas dengan laporan backtest-sop pada data sintetis */
const ROOT = fileURLToPath(new URL("..", import.meta.url));
const work = mkdtempSync(join(tmpdir(), "ans-lab-"));
try {
  const run = (args: string[]) => {
    try {
      execFileSync(process.execPath, args, { stdio: ["ignore", "ignore", "pipe"], cwd: ROOT });
    } catch (e: any) {
      assert.fail(`Subproses gagal: ${args.join(" ")}\n${e?.stderr?.toString() ?? e}`);
    }
  };
  const csvDir = join(work, "syn");
  run([join(ROOT, "tests", "gen-synthetic.mjs"), csvDir, "80", "400"]);
  for (const mode of ["two_day_flip", "eod_hybrid"]) {
    const out = join(work, mode);
    run(["--experimental-strip-types", "--import", pathToFileURL(join(ROOT, "tests", "register.mjs")).href, join(ROOT, "scripts", "backtest-sop.ts"), csvDir, "--sl-mode", mode, "--out", out, "--dump"]);
    const report = readFileSync(join(out, "sop-report.md"), "utf8");
    const pick = (re: RegExp) => Number((report.match(re) ?? [])[1]?.replace("+", ""));
    const r: LabRun = {
      variantId: mode, label: mode, dataFrom: "2024-01-01", dataTo: "2024-12-31", codeHash: "abcdef12", capital: 1e9, params: null,
      trades: parseTradesCsv(readFileSync(join(out, "sop-trades.csv"), "utf8")),
      equity: parseEquityCsv(readFileSync(join(out, "sop-equity-curve.csv"), "utf8")),
    };
    assert.equal(validateRun(r).ok, true);
    const mm = runMetrics(r, 100);
    assert.equal(mm.n, pick(/Total Transaksi Selesai:\*\* (\d+)/), mode + " jumlah transaksi");
    near(mm.winRate, pick(/Win Rate:\*\* \*\*([\d.]+)%/), 0.006, mode + " win rate");
    near(mm.profitFactor, pick(/Profit Factor:\*\* \*\*([\d.]+)/), 0.006, mode + " profit factor");
    near(mm.avgWin, pick(/Avg Win\):\*\* \*\*([+\d.]+)%/), 0.006, mode + " avg win");
    near(mm.avgLoss, pick(/Avg Loss\):\*\* \*\*(-[\d.]+)%/), 0.006, mode + " avg loss");
    near(mm.expectancy, pick(/Expectancy\):\*\* \*\*([+-]?[\d.]+)%/), 0.006, mode + " expectancy");
    near(mm.cagrPct, pick(/CAGR\):\*\* \*\*([+-]?[\d.]+)% \/ tahun/), 0.006, mode + " CAGR");
    near(mm.maxDdPct, pick(/Max Drawdown Portofolio[^*]*\*\* \*\*(-?[\d.]+)%/), 0.006, mode + " max drawdown");
  }
  console.log("lab (paritas dengan laporan backtest) OK: CAGR, drawdown, win rate, PF, expectancy identik");
} finally {
  rmSync(work, { recursive: true, force: true });
}
