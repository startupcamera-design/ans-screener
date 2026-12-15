// Forward test: simulator per sinyal (src/lib/forward.ts) dan ringkasan hasil (src/lib/forward-stats.ts).
// Inti: setiap transaksi backtest-sop direproduksi PERSIS oleh simulateTrade (tanpa batas modal/slot).
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { INDEX_TICKER, ST_MULT, ST_PERIOD } from "../src/lib/config.ts";
import { normalizeTicker, validateRow } from "../src/lib/csv.ts";
import { FEE_BUY, FEE_SELL, outcomeRow, simulateTrade, type FwdBar } from "../src/lib/forward.ts";
import { BACKTEST_REF, compareToBacktest, pairedDiff, sinceDate, summarizeOutcomes } from "../src/lib/forward-stats.ts";
import { computeMetrics, type VBar } from "../src/lib/metrics.ts";
import { variantByMode } from "../src/lib/variants.ts";
import { supertrend } from "../src/lib/supertrend.ts";

const near = (a: number | null, b: number, tol: number, msg = "") => assert.ok(a !== null && Math.abs(a - b) <= tol, `${msg} ${a} vs ${b}`);

/* ================= skenario tangan ================= */
const bar = (date: string, o: number, h: number, l: number, c: number, trend: 1 | -1 | null = 1, stLine: number | null = 950, volume = 1e6): FwdBar =>
  ({ date, open: o, high: h, low: l, close: c, volume, trend, stLine });
const sig = { close: 1000, stLine: 950, ihsgBullish: true };
const prior = [bar("2026-12-09", 990, 1005, 985, 995), bar("2026-12-10", 995, 1010, 990, 1000)];
const costPct = (buy: number, sell: number) => ((sell * (1 - FEE_SELL)) / (buy * (1 + FEE_BUY)) - 1) * 100;

// belum ada bar entry
assert.equal(simulateTrade(sig, prior, []).status, "WAITING");
// anti-FOMO: open gap up di atas batas (close 1000 → batas 1010)
let r = simulateTrade(sig, prior, [bar("2026-12-11", 1015, 1030, 1010, 1020)]);
assert.deepEqual([r.status, r.skippedReason], ["SKIPPED", "GAP_UP"]);
// tidak diperdagangkan (volume 0)
r = simulateTrade(sig, prior, [bar("2026-12-11", 1000, 1000, 1000, 1000, 1, 950, 0)]);
assert.deepEqual([r.status, r.skippedReason], ["SKIPPED", "NO_TRADE"]);
// terlalu mahal untuk 1 lot dengan alokasi 4% (harga 500.000/saham → 1 lot = Rp 50 juta > 40 juta)
r = simulateTrade({ close: 500000, stLine: 480000, ihsgBullish: true }, prior, [bar("2026-12-11", 500000, 505000, 499000, 500000, 1, 480000)]);
assert.deepEqual([r.status, r.skippedReason], ["SKIPPED", "LOTS"]);

// beli di open, lalu hard SL −8% tersentuh (SL = 920)
r = simulateTrade(sig, prior, [bar("2026-12-11", 1000, 1010, 990, 1000), bar("2026-12-14", 1000, 1005, 915, 930)]);
assert.equal(r.status, "DONE");
assert.deepEqual([r.entryDate, r.entryPrice, r.lots, r.exitDate, r.exitReason, r.holdingBars], ["2026-12-11", 1000, 400, "2026-12-14", "AUTO_SL_INTRADAY", 2]);
near(r.exitPrice, 920 / (1 - 0) , 0.01); // jual di SL 920 (biaya jual dikembalikan pada harga rata-rata)
near(r.pnlPct, costPct(1000, 920), 0.001, "pnl SL");
// gap down melewati SL: terisi di open (lebih buruk dari SL)
r = simulateTrade(sig, prior, [bar("2026-12-11", 1000, 1010, 990, 1000), bar("2026-12-14", 890, 900, 880, 895)]);
near(r.exitPrice, 890, 0.01);
near(r.pnlPct, costPct(1000, 890), 0.001);
assert.ok(r.mae !== null && r.mae <= -10);

// konfirmasi 2 hari di bawah Supertrend (SL-7): hari-1 ditahan (rugi −4% > −5%), hari-2 → jual di open hari-3
r = simulateTrade(sig, prior, [
  bar("2026-12-11", 1000, 1005, 985, 990, 1, 950), // bar entry (di atas garis)
  bar("2026-12-14", 985, 990, 955, 960, 1, 970), // close 960 < garis 970 → hari ke-1, rugi −4%: tahan
  bar("2026-12-15", 960, 965, 950, 955, 1, 970), // hari ke-2 → sinyal jual
  bar("2026-12-16", 950, 955, 940, 945, 1, 970), // jual di open 950
]);
assert.deepEqual([r.status, r.exitReason, r.exitDate, r.exitPrice, r.holdingBars], ["DONE", "BEARISH_FLIP", "2026-12-16", 950, 3]);
near(r.pnlPct, costPct(1000, 950), 0.001);
// sama, tetapi data berhenti setelah hari-2: posisi terbuka dengan rencana jual besok
r = simulateTrade(sig, prior, [
  bar("2026-12-11", 1000, 1005, 985, 990, 1, 950), bar("2026-12-14", 985, 990, 955, 960, 1, 970), bar("2026-12-15", 960, 965, 950, 955, 1, 970),
]);
assert.deepEqual([r.status, r.pendingExit, r.lastDate, r.lastClose], ["OPEN", "BEARISH_FLIP", "2026-12-15", 955]);
near(r.openPnlPct, costPct(1000, 955), 0.001);
// breakeven lock: profit ≥ +8% → SL naik ke harga beli +0,5%, lalu tersentuh → keluar sedikit di atas harga beli.
// (Beli di 1010 agar 1010 × 1,005 = 1015,05 → fraksi 1015; pada beli 1000 backtest memberi 1000 karena artefak floating-point
// yang sengaja dikunci, lihat docs/CORE.md bagian 7.)
r = simulateTrade(sig, prior, [
  bar("2026-12-11", 1010, 1100, 1010, 1095, 1, 950), // +8,4%: SL → 1015
  bar("2026-12-14", 1090, 1095, 1000, 1010, 1, 950), // low 1000 ≤ 1015 → keluar di 1015
]);
assert.deepEqual([r.status, r.exitReason, r.exitPrice, r.entryPrice], ["DONE", "AUTO_SL_INTRADAY", 1015, 1010]);
// TP parsial 50%: lonjakan ≥ 12% menjual setengah lot di close. Pada hari yang sama profit > +8%, jadi SL naik ke breakeven
// (1015 dari beli 1010), yang lebih tinggi daripada SL ketat Low-3-hari (985); SL aktif = yang tertinggi.
r = simulateTrade(sig, prior, [
  bar("2026-12-11", 1010, 1015, 1005, 1010, 1, 950),
  bar("2026-12-14", 1020, 1200, 1020, 1180, 1, 950), // +16,8% sehari → jual 198 dari 396 lot di 1180
  bar("2026-12-15", 1175, 1190, 980, 1000, 1, 950), // low 980 ≤ 1015 → sisa lot keluar di 1015
]);
assert.deepEqual([r.status, r.partialTp, r.exitReason, r.lots], ["DONE", true, "AUTO_SL_INTRADAY", 396]);
near(r.exitPrice, (198 * 1180 + 198 * 1015) / 396, 0.01, "harga jual rata-rata");
const netTp = (198 * 100 * 1180 + 198 * 100 * 1015) * (1 - FEE_SELL);
const costTp = 396 * 100 * 1010 * (1 + FEE_BUY);
near(r.pnlPct, ((netTp - costTp) / costTp) * 100, 0.001, "pnl dengan TP parsial");
// r5/r10/r20 dihitung dari close bar ke-N sejak entry
const long = Array.from({ length: 22 }, (_, i) => bar(`2027-01-${String(i + 1).padStart(2, "0")}`, 1000 + i, 1005 + i, 995 + i, 1000 + i * 2, 1, 950));
r = simulateTrade(sig, prior, long);
near(r.r5, (long[4].close / 1000 - 1) * 100, 0.0001);
near(r.r10, (long[9].close / 1000 - 1) * 100, 0.0001);
near(r.r20, (long[19].close / 1000 - 1) * 100, 0.0001);
assert.equal(simulateTrade(sig, prior, long.slice(0, 4)).r5, null);
// time-stop: ≥ 20 bar dan profit < +4% → keluar di open bar ke-21
const flat = Array.from({ length: 22 }, (_, i) => bar(`2027-02-${String(i + 1).padStart(2, "0")}`, 1000, 1010, 990, 1000 + (i % 2), 1, 950));
r = simulateTrade(sig, prior, flat);
assert.deepEqual([r.status, r.exitReason, r.holdingBars], ["DONE", "TIME_STOP", 20]);
// baris outcome untuk disimpan
const row = outcomeRow({ ticker: "BBCA.JK", signalDate: "2026-12-10", scoreVersion: "v1", score: 90, close: 1000 }, "sl7_two_day_flip", "SOP-A-SL7-v1", r);
assert.equal(row.status, "DONE");
assert.equal(row.signal_score, 90);
assert.equal(row.variant_id, "sl7_two_day_flip");
console.log("forward (skenario) OK");

/* ================= ringkasan ================= */
const o = (pnl: number | null, status = "DONE", d = "2026-12-01") => ({ status, pnl_pct: pnl, signal_date: d });
let s = summarizeOutcomes([o(10), o(-5), o(-4), o(20), o(-6), o(null, "OPEN"), o(null, "SKIPPED"), o(null, "WAITING")]);
assert.deepEqual([s.signals, s.n, s.wins, s.open, s.skipped, s.waiting], [8, 5, 2, 1, 1, 1]);
near(s.winRate, 40, 1e-9);
near(s.avg, 3, 1e-9);
near(s.avgWin, 15, 1e-9);
near(s.avgLoss, -5, 1e-9);
near(s.profitFactor, 30 / 15, 1e-9);
assert.deepEqual([s.best, s.worst, s.median], [20, -6, -4]);
near(s.trimmedAvg, -5.5, 1e-9); // tanpa 3 terbaik (20, 10, −4): sisa −6 dan −5
assert.equal(summarizeOutcomes([]).avg, null);
assert.equal(summarizeOutcomes([o(5), o(6)]).profitFactor, Infinity);
assert.equal(summarizeOutcomes([o(-5)]).profitFactor, 0);
assert.equal(summarizeOutcomes([o(5), o(6), o(7)]).trimmedAvg, null); // ≤ 3 transaksi: tidak bermakna
assert.equal(sinceDate([o(1, "DONE", "2026-11-01"), o(1, "DONE", "2026-12-01")], "2026-11-15").length, 1);
assert.equal(sinceDate([o(1)], null).length, 1);

// perbandingan dengan backtest
assert.equal(compareToBacktest(summarizeOutcomes([o(5), o(-5)])).verdict, "BELUM_CUKUP");
const many = (mean: number, n = 60) => summarizeOutcomes(Array.from({ length: n }, (_, i) => o(mean + (i % 2 ? 6 : -6))));
assert.equal(compareToBacktest(many(BACKTEST_REF.expectancyPct)).verdict, "SESUAI");
assert.equal(compareToBacktest(many(-1)).verdict, "JAUH_DI_BAWAH");
assert.equal(compareToBacktest(many(1.9)).verdict, "DI_BAWAH");
assert.equal(compareToBacktest(many(6)).verdict, "DI_ATAS");
// perbandingan berpasangan challenger vs champion
const pr = (t: string, d: string, pnl: number | null, status = "DONE") => ({ ticker: t, signal_date: d, status, pnl_pct: pnl });
const champ = [pr("A", "d1", 5), pr("B", "d1", -4), pr("C", "d2", 10), pr("D", "d2", null, "OPEN"), pr("E", "d3", 7)];
const chall = [pr("A", "d1", 6), pr("B", "d1", -4), pr("C", "d2", 8), pr("F", "d3", 3), pr("D", "d2", 1)];
let pd = pairedDiff(champ, chall);
assert.equal(pd.pairs, 3); // A, B, C (D belum selesai di champion)
near(pd.meanDiff, (1 + 0 - 2) / 3, 1e-9);
assert.deepEqual([pd.onlyChampN, pd.onlyChampAvg, pd.onlyChallN, pd.onlyChallAvg], [1, 7, 2, 2]); // E hanya champion; F dan D (selesai) hanya challenger
assert.equal(pd.z, null); // < 10 pasangan: tanpa z
const many2 = Array.from({ length: 20 }, (_, i) => pr(`T${i}`, "d1", i % 2 ? 4 : -2));
pd = pairedDiff(many2, many2.map((r, i) => ({ ...r, pnl_pct: Number(r.pnl_pct) + (i % 5 === 0 ? 1.5 : 0.5) })));
assert.equal(pd.pairs, 20);
assert.ok(pd.meanDiff! > 0.5 && pd.z! > 2);
assert.deepEqual(pairedDiff([], []), { pairs: 0, meanDiff: null, z: null, onlyChampN: 0, onlyChampAvg: null, onlyChallN: 0, onlyChallAvg: null });
console.log("forward-stats OK");

/* ================= paritas dengan backtest-sop ================= */
const ROOT = fileURLToPath(new URL("..", import.meta.url));
const work = mkdtempSync(join(tmpdir(), "ans-fwd-"));
try {
  const csvDir = join(work, "syn");
  const run = (args: string[]) => {
    try {
      execFileSync(process.execPath, args, { stdio: ["ignore", "ignore", "pipe"], cwd: ROOT });
    } catch (e: any) {
      assert.fail(`Subproses gagal: ${args.join(" ")}\n${e?.stderr?.toString() ?? e}`);
    }
  };
  run([join(ROOT, "tests", "gen-synthetic.mjs"), csvDir, "80", "400"]);

  // seri harga + indikator per ticker, dibangun dengan fungsi library yang sama dengan backtest
  const raw = new Map<string, VBar[]>();
  for (const f of readdirSync(csvDir).filter((x) => x.endsWith(".csv"))) {
    const lines = readFileSync(join(csvDir, f), "utf8").split(/\r?\n/).filter(Boolean);
    const head = lines[0].split(",");
    for (const line of lines.slice(1)) {
      const c = line.split(",");
      const rec: Record<string, string> = {};
      head.forEach((h, i) => (rec[h] = c[i]));
      const v = validateRow(rec);
      if (v.status !== "ok" || v.row.ticker === INDEX_TICKER) continue;
      const { ticker, date, open, high, low, close, volume } = v.row;
      if (!raw.has(ticker)) raw.set(ticker, []);
      raw.get(ticker)!.push({ date, open, high, low, close, volume } as VBar);
    }
  }
  const seriesCache = new Map<string, FwdBar[]>();
  const fwdSeries = (ticker: string): FwdBar[] => {
    let s = seriesCache.get(ticker);
    if (s) return s;
    const vb = raw.get(ticker)!.sort((a, b) => (a.date < b.date ? -1 : 1));
    const st = supertrend(vb, ST_PERIOD, ST_MULT);
    s = vb.map((b, i) => {
      const m = computeMetrics(vb, st, i);
      return { date: b.date, open: b.open, high: b.high, low: b.low, close: b.close, volume: b.volume, trend: m ? m.trend : null, stLine: m ? m.stLine : null };
    });
    seriesCache.set(ticker, s);
    return s;
  };

  let compared = 0;
  const modes = ["two_day_flip", "eod_hybrid", "early_be6", "ratchet_lock", "baseline", "buf1"];
  for (const mode of modes) {
    const out = join(work, "out-" + mode);
    run([
      "--experimental-strip-types", "--import", pathToFileURL(join(ROOT, "tests", "register.mjs")).href,
      join(ROOT, "scripts", "backtest-sop.ts"), csvDir, "--sl-mode", mode, "--capital", "10000000000000", "--max-pos", "9999", "--out", out, "--dump",
    ]);
    const lines = readFileSync(join(out, "sop-trades.csv"), "utf8").trim().split("\n");
    const head = lines[0].split(",");
    const p = variantByMode(mode)!.params;
    for (const line of lines.slice(1)) {
      const c = line.split(",");
      const t: Record<string, string> = {};
      head.forEach((h, i) => (t[h] = c[i]));
      const ticker = normalizeTicker(t.ticker)!;
      const bars = fwdSeries(ticker);
      const idx = bars.findIndex((b) => b.date === t.buy_date);
      assert.ok(idx >= 1, `tanggal beli tidak ditemukan: ${ticker} ${t.buy_date}`);
      const sigBar = bars[idx - 1];
      const res = simulateTrade(
        { close: sigBar.close, stLine: sigBar.stLine as number, ihsgBullish: t.ihsg_bullish === "1" },
        bars.slice(Math.max(0, idx - 2), idx),
        bars.slice(idx),
        p
      );
      const tag = `${mode} ${ticker} ${t.buy_date}`;
      assert.equal(res.status, "DONE", tag);
      assert.equal(res.entryDate, t.buy_date, tag);
      assert.equal(res.lots, Number(t.lots), tag + " lot");
      assert.equal(res.exitDate, t.sell_date, tag + " tanggal jual");
      assert.equal(res.exitReason, t.exit_reason, tag + " alasan");
      assert.equal(res.holdingBars, Number(t.hold_bars), tag + " lama pegang");
      assert.equal(res.partialTp, t.partial_tp === "1", tag + " TP parsial");
      near(res.pnlPct, Number(t.net_pnl_pct), 0.006, tag + " pnl%");
      near(res.exitPrice, Number(t.avg_exit_price), 0.011, tag + " harga jual rata-rata");
      compared++;
    }
  }
  assert.ok(compared >= 150, `transaksi yang dibandingkan terlalu sedikit: ${compared}`);
  console.log(`forward (paritas dengan backtest) OK: ${compared} transaksi dari ${modes.length} mode SL direproduksi persis`);
} finally {
  rmSync(work, { recursive: true, force: true });
}
