// Tes aturan SOP (src/lib/sop.ts, src/lib/variants.ts) dan paritas skor aplikasi ↔ backtest (tugas 1.3, 1.4, 1.6).
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { join } from "node:path";
import { computeMetrics, metricsFromDb, type VBar } from "../src/lib/metrics.ts";
import { scoreMetrics } from "../src/lib/scoring.ts";
import { supertrend } from "../src/lib/supertrend.ts";
import { ST_MULT, ST_PERIOD } from "../src/lib/config.ts";
import * as advisor from "../src/lib/portfolio-advisor.ts";
import {
  SOP_BENCHMARK_CONFIG, allocationRp, buildEntryPlan, calcBreakevenLockPrice, calcHardSlPrice, entryLimitPrice,
  evaluateEod, floorToIdxTick, floorToIdxTickBt, getIdxTick, initialSl, isTopPick, partialTpTriggered, stDistance,
  tightSlAfterPartial, type PositionState, type TopPickInput,
} from "../src/lib/sop.ts";
import { CHAMPION, VARIANTS, getVariant, variantByMode } from "../src/lib/variants.ts";

/* ---- 1) Registry varian */
assert.equal(VARIANTS.filter((v) => v.role === "CHAMPION").length, 1);
assert.equal(CHAMPION.params.exit.mode, "two_day_flip");
assert.equal(new Set(VARIANTS.map((v) => v.id)).size, VARIANTS.length);
// Mode SL boleh sama (challenger berbagi aturan keluar champion), tetapi mode ARCHIVE + champion harus unik dan champion paling awal
assert.equal(new Set(VARIANTS.filter((v) => v.role !== "CHALLENGER").map((v) => v.params.exit.mode)).size, VARIANTS.filter((v) => v.role !== "CHALLENGER").length);
assert.equal(variantByMode("two_day_flip"), CHAMPION);
assert.ok(VARIANTS.filter((v) => v.role === "CHALLENGER").length <= 4); // batas jumlah challenger (multiple testing)
// Setiap challenger hanya berbeda dari champion pada satu kelompok parameter yang disengaja
for (const v of VARIANTS.filter((x) => x.role === "CHALLENGER")) {
  assert.deepEqual(v.params.exit, CHAMPION.params.exit, v.id);
  const diffEntry = Object.keys(v.params.entry).filter((k) => (v.params.entry as any)[k] !== (CHAMPION.params.entry as any)[k]);
  const diffAlloc = Object.keys(v.params.alloc).filter((k) => (v.params.alloc as any)[k] !== (CHAMPION.params.alloc as any)[k]);
  assert.ok(diffEntry.length + diffAlloc.length >= 1, v.id + " identik dengan champion");
}
assert.equal(getVariant("sl7_two_day_flip"), CHAMPION);
assert.equal(variantByMode("eod_hybrid")?.id, "sl3_eod_hybrid");
assert.equal(variantByMode("tidak-ada"), undefined);
// filter harga minimal (C1)
const c1 = getVariant("c1_minprice100")!.params;
assert.equal(isTopPick({ ...{ volume: 1e6, eligible: true, trend: 1, hasMetrics: true, stLine: 95, score: 90, slRiskPct: -5, barsInTrend: 12 } as TopPickInput, close: 99 }, c1), false);
assert.equal(isTopPick({ ...{ volume: 1e6, eligible: true, trend: 1, hasMetrics: true, stLine: 95, score: 90, slRiskPct: -5, barsInTrend: 12 } as TopPickInput, close: 100 }, c1), true);
assert.equal(isTopPick({ ...{ volume: 1e6, eligible: true, trend: 1, hasMetrics: true, stLine: 95, score: 90, slRiskPct: -5, barsInTrend: 12 } as TopPickInput, close: 3 }), true); // champion tanpa batas harga
assert.equal(getVariant("c2_flatalloc")!.params.alloc.bearishFactor, 1);
assert.equal(allocationRp(40_000_000, false, getVariant("c2_flatalloc")!.params), 40_000_000);
assert.equal(isTopPick({ ...{ volume: 1e6, eligible: true, trend: 1, hasMetrics: true, stLine: 95, score: 90, slRiskPct: -5, barsInTrend: 3 } as TopPickInput }, getVariant("c3_wideage")!.params), true);
assert.equal(isTopPick({ ...{ volume: 1e6, eligible: true, trend: 1, hasMetrics: true, stLine: 95, score: 90, slRiskPct: -5, barsInTrend: 3 } as TopPickInput }), false);
console.log("variants OK");

/* ---- 2) SOP_BENCHMARK_CONFIG tidak berubah dibanding versi sebelum dipusatkan (dipakai UI) */
assert.deepStrictEqual(JSON.parse(JSON.stringify(SOP_BENCHMARK_CONFIG)), {
  strategyName: "SOP ANS Screener · Skenario A + SL-7 (2-Day Flip Confirm)",
  periodLabel: "2025-06-13 s/d 2026-11-23 (352 hari bursa)",
  initialCapitalRp: 1_000_000_000, maxPositions: 25, allocBullishRp: 40_000_000, allocBearishRp: 20_000_000,
  minEntryScore: 86, maxInitialSlRiskPct: -8, idealTrendAgeRange: [5, 40], antiFomoMaxGapPct: 1.5,
  hardStopLossPct: -8, breakevenLockTriggerPct: 8, breakevenLockTargetPct: 0.5, bearishFlipConfirmDays: 2,
  bearishFlipImmediateLossPct: -5, partialTpDailyJumpPct: 12, partialTpFloatingPct: 15, timeStopBars: 20,
  timeStopMinProfitPct: 4,
  backtestMetrics: { cagrPct: 25.94, totalReturnPct: 39.29, maxDrawdownPct: -7.9, winRatePct: 37.38, profitFactor: 1.81, expectancyPct: 3, avgWinPct: 17.52, avgLossPct: -5.66 },
});
// advisor mengekspor ulang fungsi yang sama (impor lama di komponen UI tetap valid)
assert.equal(advisor.SOP_BENCHMARK_CONFIG, SOP_BENCHMARK_CONFIG);
assert.equal(advisor.floorToIdxTick, floorToIdxTick);
assert.equal(advisor.calcHardSlPrice, calcHardSlPrice);
console.log("config + re-export OK");

/* ---- 3) Fraksi BEI */
assert.deepEqual([199, 200, 499, 500, 1999, 2000, 4999, 5000].map(getIdxTick), [1, 2, 2, 5, 5, 10, 10, 25]);
assert.equal(floorToIdxTick(1234, 0), 1230);
assert.equal(calcHardSlPrice(1000), 920); // −8%
assert.equal(calcHardSlPrice(5010), 4600); // 4609,2 → fraksi 10
assert.equal(calcBreakevenLockPrice(1000), 1005); // +0,5%
// Pada 0 tick mundur, versi UI dan versi backtest identik
for (let p = 50; p < 20000; p += 7.3) assert.equal(floorToIdxTick(p, 0), floorToIdxTickBt(p, 0), `p=${p}`);
// Beda yang diketahui: mundur 1 tick tepat di batas fraksi (UI = BEI-benar, backtest = versi lama)
assert.equal(floorToIdxTick(200, 1), 199);
assert.equal(floorToIdxTickBt(200, 1), 198);
assert.equal(floorToIdxTick(500, 1), 498);
assert.equal(floorToIdxTickBt(500, 1), 495);
// Di luar batas fraksi keduanya sama
assert.equal(floorToIdxTick(1234, 1), floorToIdxTickBt(1234, 1));
console.log("tick OK");

/* ---- 4) Top Pick */
const base: TopPickInput = { volume: 1e6, eligible: true, trend: 1, hasMetrics: true, stLine: 950, score: 90, slRiskPct: -5, barsInTrend: 12 };
assert.equal(isTopPick(base), true);
assert.equal(isTopPick({ ...base, score: 85 }), false);
assert.equal(isTopPick({ ...base, score: 86 }), true);
assert.equal(isTopPick({ ...base, slRiskPct: -8 }), true);
assert.equal(isTopPick({ ...base, slRiskPct: -8.01 }), false);
assert.equal(isTopPick({ ...base, slRiskPct: null }), false);
assert.equal(isTopPick({ ...base, barsInTrend: 4 }), false);
assert.equal(isTopPick({ ...base, barsInTrend: 5 }), true);
assert.equal(isTopPick({ ...base, barsInTrend: 40 }), true);
assert.equal(isTopPick({ ...base, barsInTrend: 41 }), false);
assert.equal(isTopPick({ ...base, trend: -1 }), false);
assert.equal(isTopPick({ ...base, eligible: false }), false);
assert.equal(isTopPick({ ...base, volume: 0 }), false);
assert.equal(isTopPick({ ...base, hasMetrics: false }), false);
assert.equal(isTopPick({ ...base, stLine: null }), false);
const d = stDistance(1000, 950);
assert.equal(d.slTick, 945); // 950 − 1 tick (fraksi 5)
assert.equal(Math.round((d.riskPct as number) * 100) / 100, -5.5);
console.log("top pick OK");

/* ---- 5) Entry, alokasi, SL awal */
// Artefak floating-point warisan backtest: 1000 × 1,015 = 1014,9999… → dibulatkan ke 1010, bukan 1015.
// Sengaja dikunci agar aplikasi dan backtest persis sama (lihat docs/CORE.md bagian 7).
assert.equal(entryLimitPrice(1000), 1010);
assert.equal(entryLimitPrice(1001), 1015);
assert.equal(entryLimitPrice(1234), 1250); // 1252,5 → fraksi 5
assert.equal(allocationRp(40_000_000, true), 40_000_000);
assert.equal(allocationRp(40_000_000, false), 20_000_000);
assert.equal(initialSl(900, 1000), 920); // champion: hard −8% dari harga beli
const plan = buildEntryPlan({ close: 1000, stLine: 950, ihsgBullish: true, baseAllocRp: 40_000_000 });
assert.deepEqual({ ...plan, stDistancePct: Math.round((plan.stDistancePct as number) * 10) / 10 },
  { maxBuyPrice: 1010, hardSlAtMaxBuy: 925, allocRp: 40_000_000, lotsAtMaxBuy: 396, stDistancePct: -5.5 });
const ev = (mode: string) => variantByMode(mode)!.params;
assert.equal(initialSl(1000, 1000, 0, ev("baseline")), 995);
assert.equal(initialSl(1000, 1000, 0, ev("buf1")), Math.max(floorToIdxTickBt(990, 1), floorToIdxTickBt(915, 0)));
assert.equal(initialSl(1000, 1000, 30, ev("atr_chandelier")), 925); // 1000 − 2,5×30 = 925 (> 920)
assert.equal(initialSl(1000, 1000, 0, ev("atr_chandelier")), 920);
console.log("entry OK");

/* ---- 6) Exit: evaluateEod (aturan SL-7) */
const pos = (o: Partial<PositionState> = {}): PositionState => ({ buyPrice: 1000, activeSl: 920, holdingBars: 3, belowStStreak: 0, highestClose: 1000, ...o });
const bar = (close: number, o: Partial<{ trend: 1 | -1 | null; stLine: number | null; atrPct: number | null }> = {}) =>
  ({ close, trend: 1 as 1 | -1 | null, stLine: 950 as number | null, atrPct: 3 as number | null, ...o });

// konfirmasi 2 hari: hari ke-1 di bawah ST dan rugi > −5% → TAHAN
let r = evaluateEod(pos(), bar(960, { stLine: 970 }));
assert.equal(r.exit, null); assert.equal(r.belowStStreak, 1);
// hari ke-2 → jual
r = evaluateEod(pos({ belowStStreak: 1 }), bar(955, { stLine: 970 }));
assert.equal(r.exit, "BEARISH_FLIP"); assert.equal(r.belowStStreak, 2);
// hari ke-1 tetapi rugi ≤ −5% → langsung jual
r = evaluateEod(pos(), bar(945, { stLine: 970 }));
assert.equal(r.exit, "BEARISH_FLIP");
// kembali di atas ST → streak reset
r = evaluateEod(pos({ belowStStreak: 1 }), bar(1010));
assert.equal(r.belowStStreak, 0); assert.equal(r.exit, null);
// trend −1 dihitung sebagai di bawah ST
r = evaluateEod(pos(), bar(990, { trend: -1, stLine: null }));
assert.equal(r.belowStStreak, 1); assert.equal(r.exit, null);
// breakeven lock: ≥ +8% → SL = beli + 0,5% (harga beli 1010 → 1015,05 → fraksi 5 = 1015)
const p1010 = (o: Partial<PositionState> = {}) => pos({ buyPrice: 1010, activeSl: 929, ...o });
r = evaluateEod(p1010(), bar(1092));
assert.equal(r.newActiveSl, 1015);
r = evaluateEod(p1010(), bar(1090)); // +7,92% belum cukup
assert.equal(r.newActiveSl, 929);
// SL tidak pernah turun
r = evaluateEod(p1010({ activeSl: 1100 }), bar(1092));
assert.equal(r.newActiveSl, 1100);
// Artefak floating-point warisan backtest: 1000 × 1,005 = 1004,999… → SL BE = 1000 (bukan 1005).
// Aplikasi (calcBreakevenLockPrice, pembulatan ke atas) memberi 1005. Selisih 1 tick pada harga tepat di fraksi; dikunci
// agar hasil acuan backtest tetap sama. Lihat docs/CORE.md bagian 7.
assert.equal(evaluateEod(pos(), bar(1080)).newActiveSl, 1000);
assert.equal(calcBreakevenLockPrice(1000), 1005);
// time-stop: ≥ 20 bar dan profit < +4%
r = evaluateEod(pos({ holdingBars: 20 }), bar(1030));
assert.equal(r.exit, "TIME_STOP");
r = evaluateEod(pos({ holdingBars: 20 }), bar(1040));
assert.equal(r.exit, null);
r = evaluateEod(pos({ holdingBars: 19 }), bar(1000));
assert.equal(r.exit, null);
// eod_hybrid: satu hari di bawah ST sudah keluar; BE baru di +10%
const hy = ev("eod_hybrid");
assert.equal(evaluateEod(pos(), bar(960, { stLine: 970 }), hy).exit, "BEARISH_FLIP");
assert.equal(evaluateEod(p1010(), bar(1100), hy).newActiveSl, 929); // +8,9% belum cukup untuk BE +10%
assert.equal(evaluateEod(p1010(), bar(1112), hy).newActiveSl, 1015);
// ratchet: +6% → +0,5%, +12% → +6%, +20% → +12%
const ra = ev("ratchet_lock");
assert.deepEqual([1071, 1132, 1213].map((c) => evaluateEod(p1010(), bar(c), ra).newActiveSl), [1015, 1070, 1130]);
// TP parsial & SL ketat
assert.equal(partialTpTriggered(12, 0), true);
assert.equal(partialTpTriggered(11.9, 14.9), false);
assert.equal(partialTpTriggered(0, 15), true);
assert.equal(tightSlAfterPartial(1234), 1225);
console.log("exit OK");

/* ---- 7) Paritas skor: aplikasi (baris DB → metricsFromDb) vs backtest (computeMetrics langsung) */
const ROOT = fileURLToPath(new URL("..", import.meta.url));
const ref = JSON.parse(readFileSync(join(ROOT, "tests", "ref.json"), "utf8"));
const bars: VBar[] = ref.bars.map((b: any, i: number) => ({ ...b, volume: 1_000_000 + (i % 7) * 100_000 }));
const st = supertrend(bars, ST_PERIOD, ST_MULT);
const rd = (v: number | null, n: number) => (v === null ? null : Math.round(v * 10 ** n) / 10 ** n);
let n = 0, exact = 0, maxDiff = 0, pickAgree = 0;
for (let e = 100; e < bars.length; e += 2) {
  const m = computeMetrics(bars, st, e);
  if (!m || m.stLine === null) continue;
  // baris seperti yang ditulis /api/recompute ke screener_metrics + dibaca lewat view screener_latest
  const row = {
    trend: m.trend, close: bars[e].close, volume: bars[e].volume, line: rd(m.stLine, 4),
    dist_atr: rd(m.distAtr, 4), rr: rd(m.rr, 4), bars_in_trend: m.barsInTrend, adx: rd(m.adx, 2),
    above_ema50: m.aboveEma50, higher_low: m.higherLow, retrace: rd(m.retrace, 4), vol_ratio: rd(m.volRatio, 4),
    ret60: rd(m.ret60, 4), avg_value20: Math.round(m.avgValue20), atr_pct: rd(m.atrPct, 4),
    pattern: m.pattern, pattern_age: m.patternAge, flips60: m.flips60 ?? null, er30: rd(m.er30 ?? null, 4),
  };
  const app = metricsFromDb(row)!;
  const sBt = scoreMetrics(m, 0.5);
  const sApp = scoreMetrics(app, 0.5);
  n++;
  const diff = Math.abs(sBt.total - sApp.total);
  if (diff === 0) exact++;
  maxDiff = Math.max(maxDiff, diff);
  assert.equal(sBt.eligible, sApp.eligible, `eligible beda di e=${e}`);
  // keputusan Top Pick (versi backtest vs versi aplikasi)
  const dBt = stDistance(bars[e].close, m.stLine);
  const dApp = stDistance(bars[e].close, app.stLine as number);
  const pBt = isTopPick({ volume: 1, eligible: sBt.eligible, trend: m.trend, hasMetrics: true, stLine: m.stLine, score: sBt.total, slRiskPct: dBt.riskPct, barsInTrend: m.barsInTrend });
  const pApp = isTopPick({ volume: 1, eligible: sApp.eligible, trend: app.trend, hasMetrics: true, stLine: app.stLine, score: sApp.total, slRiskPct: dApp.riskPct, barsInTrend: app.barsInTrend });
  if (pBt === pApp) pickAgree++;
}
console.log(`paritas: ${n} titik, skor persis sama ${exact} (${((exact / n) * 100).toFixed(1)}%), selisih maks ${maxDiff}, keputusan Top Pick sama ${pickAgree}/${n}`);
assert.ok(n >= 20, "terlalu sedikit titik uji");
assert.ok(maxDiff <= 1, `selisih skor aplikasi vs backtest ${maxDiff} > 1`);
assert.ok(exact / n >= 0.9, "terlalu banyak titik dengan skor berbeda");
assert.equal(pickAgree, n, "keputusan Top Pick berbeda");
console.log("sop OK");
