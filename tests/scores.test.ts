// Skor harian tersimpan (src/lib/scores.ts): paritas dengan perhitungan langsung, filter, dan Top Pick.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { INDEX_TICKER, ST_MULT, ST_PERIOD } from "../src/lib/config.ts";
import { computeMetrics, metricsFromDb, type VBar } from "../src/lib/metrics.ts";
import { topPicksFromRows } from "../src/lib/pipeline.ts";
import { computeDailyScores } from "../src/lib/scores.ts";
import { percentileMap, scoreMetrics } from "../src/lib/scoring.ts";
import { SCORE_VERSION, isTopPick, stDistance } from "../src/lib/sop.ts";
import { supertrend } from "../src/lib/supertrend.ts";

const ROOT = fileURLToPath(new URL("..", import.meta.url));
const ref = JSON.parse(readFileSync(join(ROOT, "tests", "ref.json"), "utf8"));
const bars: VBar[] = ref.bars.map((b: any, i: number) => ({ ...b, volume: 1_000_000 + (i % 7) * 100_000 }));
const st = supertrend(bars, ST_PERIOD, ST_MULT);
const rd = (v: number | null, n: number) => (v === null ? null : Math.round(v * 10 ** n) / 10 ** n);

function dbRow(e: number, ticker: string, date: string, over: Record<string, unknown> = {}) {
  const m = computeMetrics(bars, st, e)!;
  return {
    ticker, date, trend: m.trend, close: bars[e].close, volume: bars[e].volume, line: rd(m.stLine, 4),
    dist_atr: rd(m.distAtr, 4), rr: rd(m.rr, 4), bars_in_trend: m.barsInTrend, adx: rd(m.adx, 2), above_ema50: m.aboveEma50,
    higher_low: m.higherLow, retrace: rd(m.retrace, 4), vol_ratio: rd(m.volRatio, 4), ret60: rd(m.ret60, 4),
    avg_value20: Math.round(m.avgValue20), atr_pct: rd(m.atrPct, 4), pattern: m.pattern, pattern_age: m.patternAge,
    flips60: m.flips60 ?? null, er30: rd(m.er30 ?? null, 4), ...over,
  };
}

// Kumpulan baris: titik-titik berbeda dari data referensi sebagai "saham" berbeda
const D = "2026-12-14";
const rows: any[] = [];
let n = 0;
for (let e = 100; e < bars.length; e += 5) rows.push(dbRow(e, `T${String(n++).padStart(3, "0")}.JK`, D));
rows.push(dbRow(120, "OLD.JK", "2026-12-10")); // data lama (stale)
rows.push(dbRow(120, "ILLIQ.JK", D, { avg_value20: 1000 })); // tidak likuid
rows.push(dbRow(120, INDEX_TICKER, D, { trend: -1 })); // indeks: tidak diberi skor, hanya konteks rezim
assert.ok(rows.length > 20);

const out = computeDailyScores(rows);
assert.equal(out.date, D);
assert.equal(out.ihsgTrend, -1);
assert.equal(out.fresh, rows.length - 2); // tanpa OLD.JK dan indeks

// 1) hanya yang lolos filter keras pada tanggal terbaru; indeks dan stale tidak ada
const names = new Set(out.scores.map((s) => s.ticker));
assert.ok(!names.has("OLD.JK") && !names.has(INDEX_TICKER) && !names.has("ILLIQ.JK"));
assert.ok(out.scores.length > 0 && out.scores.length < out.fresh, `eligible=${out.scores.length} fresh=${out.fresh}`);

// 2) paritas dengan perhitungan langsung (cara Screener): metricsFromDb → scoreMetrics dengan persentil rs
const data = rows.filter((x) => x.ticker !== INDEX_TICKER);
const metrics = data.map((x) => metricsFromDb(x));
const pm = percentileMap(data.map((x, i) => ({ key: x.ticker, value: x.date === D ? metrics[i]?.ret60 ?? null : null })));
let compared = 0;
data.forEach((x, i) => {
  if (x.date !== D || !metrics[i]) return;
  const res = scoreMetrics(metrics[i]!, pm.get(x.ticker) ?? null);
  const s = out.scores.find((q) => q.ticker === x.ticker);
  if (!res.eligible) return assert.equal(s, undefined, x.ticker);
  assert.ok(s, `skor hilang: ${x.ticker}`);
  assert.equal(s!.total, res.total);
  assert.equal(s!.raw_total, res.rawTotal);
  assert.equal(s!.penalty_mult, res.penaltyMultiplier);
  assert.equal(s!.ihsg_trend, -1);
  assert.equal(s!.score_version, SCORE_VERSION);
  assert.equal(s!.date, D);
  const d = stDistance(Number(x.close), metrics[i]!.stLine!);
  const top = isTopPick({
    volume: Number(x.volume), eligible: true, trend: metrics[i]!.trend, hasMetrics: true, stLine: metrics[i]!.stLine,
    score: res.total, slRiskPct: d.riskPct, barsInTrend: metrics[i]!.barsInTrend,
  });
  assert.equal(s!.top_pick, top, `top_pick beda: ${x.ticker}`);
  compared++;
});
assert.equal(compared, out.scores.length);

// 3) bentuk nilai yang akan disimpan (kolom DB)
for (const s of out.scores) {
  assert.ok(Number.isInteger(s.total) && s.total >= 0 && s.total <= 100);
  assert.ok(s.penalty_mult > 0 && s.penalty_mult <= 1);
  assert.ok(s.rs === null || (s.rs >= 0 && s.rs <= 1));
  assert.ok(Number.isFinite(s.close) && s.close > 0);
}

// 4) Top Pick: sama dengan ringkasan malam (pipeline) dan terurut skor menurun
const tp = topPicksFromRows(rows);
assert.equal(tp.date, D);
assert.deepEqual(tp.picks.map((p) => p.ticker).sort(), out.scores.filter((s) => s.top_pick).map((s) => s.ticker).sort());
for (let i = 1; i < tp.picks.length; i++) assert.ok(tp.picks[i - 1].score >= tp.picks[i].score);

// 5) deterministik + kasus tepi
assert.deepEqual(computeDailyScores(rows), out);
assert.deepEqual(computeDailyScores([]), { date: null, ihsgTrend: null, fresh: 0, scores: [] });
assert.equal(computeDailyScores([dbRow(120, INDEX_TICKER, D)]).date, null); // hanya indeks → tidak ada tanggal saham
assert.equal(computeDailyScores(rows, "v2").scores[0].score_version, "v2");
assert.equal(computeDailyScores(rows.filter((x) => x.ticker !== INDEX_TICKER)).ihsgTrend, null);
console.log(`scores OK (${out.scores.length} dari ${out.fresh} saham, ${out.scores.filter((s) => s.top_pick).length} Top Pick)`);
