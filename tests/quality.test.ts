// Kualitas data (src/lib/quality.ts) dan ringkasan malam (src/lib/pipeline.ts).
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { ST_MULT, ST_PERIOD } from "../src/lib/config.ts";
import type { PriceRow } from "../src/lib/csv.ts";
import { computeMetrics, type VBar } from "../src/lib/metrics.ts";
import { positionsNearSl, summarizeNight, topPicksFromRows } from "../src/lib/pipeline.ts";
import {
  checkCoverage, checkDates, findPriceAnomalies, isWeekend, sortFlags, summarizeFlags, validateFlags, weekdayGap,
} from "../src/lib/quality.ts";
import { supertrend } from "../src/lib/supertrend.ts";

/* ---- tanggal */
assert.equal(isWeekend("2026-12-12"), true); // Sabtu
assert.equal(isWeekend("2026-12-13"), true); // Minggu
assert.equal(isWeekend("2026-12-14"), false); // Senin
assert.equal(weekdayGap("2026-12-11", "2026-12-14"), 0); // Jum → Sen
assert.equal(weekdayGap("2026-12-14", "2026-12-15"), 0);
assert.equal(weekdayGap("2026-12-14", "2026-12-16"), 1); // Selasa terlewat
assert.equal(weekdayGap("2026-12-11", "2026-12-17"), 3); // Jum → Kam: Sen, Sel, Rab terlewat
assert.equal(weekdayGap("2026-12-14", "2026-12-14"), 0);
assert.equal(weekdayGap("2026-12-16", "2026-12-14"), 0);

let f = checkDates(["2026-12-14"], "2026-12-11");
assert.deepEqual(f, []); // normal: Jum → Sen
f = checkDates(["2026-12-17"], "2026-12-14");
assert.equal(f.length, 1);
assert.equal(f[0].type, "GAP_HARI");
assert.equal(f[0].severity, "info"); // 2 hari terlewat (Sel, Rab) = info (mungkin libur)
f = checkDates(["2026-12-21"], "2026-12-14");
assert.equal(f[0].severity, "warn"); // 4 hari kerja terlewat
f = checkDates(["2026-12-13"], "2026-12-11");
assert.ok(f.some((x) => x.type === "AKHIR_PEKAN"));
f = checkDates(["2026-12-10", "2026-12-11"], "2026-12-11");
assert.ok(f.some((x) => x.type === "DATA_LAMA"));
assert.deepEqual(checkDates([], "2026-12-11"), []);
// backfill banyak tanggal tanpa DB
f = checkDates(["2026-12-14", "2026-12-15", "2026-12-16"], null);
assert.deepEqual(f, []);

/* ---- cakupan ticker */
assert.deepEqual(checkCoverage([{ date: "2026-12-14", n: 1000 }], { date: "2026-12-11", n: 1050 }), []);
let c = checkCoverage([{ date: "2026-12-14", n: 800 }], { date: "2026-12-11", n: 1000 }, ["AAAA.JK", "BBBB.JK"]);
assert.equal(c.length, 1);
assert.equal(c[0].severity, "warn"); // turun 20%
assert.equal(c[0].detail.contoh, "AAAA.JK,BBBB.JK");
c = checkCoverage([{ date: "2026-12-14", n: 500 }], { date: "2026-12-11", n: 1000 });
assert.equal(c[0].severity, "high"); // turun 50%
assert.deepEqual(checkCoverage([{ date: "2026-12-14", n: 10 }], { date: "2026-12-11", n: 40 }), []); // sampel kecil diabaikan
assert.equal(checkCoverage([{ date: "2026-12-15", n: 600 }, { date: "2026-12-14", n: 1000 }], null).length, 1); // urut sendiri

/* ---- lonjakan harga */
const row = (ticker: string, date: string, close: number): PriceRow => ({ ticker, date, open: close, high: close, low: close, close, volume: 1 });
const last = new Map([["AAAA.JK", { date: "2026-12-11", close: 1000 }], ["BBBB.JK", { date: "2026-12-11", close: 1000 }], ["CCCC.JK", { date: "2026-12-11", close: 1000 }]]);
let a = findPriceAnomalies([row("AAAA.JK", "2026-12-14", 1100), row("BBBB.JK", "2026-12-14", 1300), row("CCCC.JK", "2026-12-14", 500)], last);
assert.equal(a.length, 2); // +10% normal; +30% warn; −50% mirip split
const byT = Object.fromEntries(a.map((x) => [x.ticker, x]));
assert.equal(byT["BBBB.JK"].type, "LONJAKAN");
assert.equal(byT["BBBB.JK"].severity, "warn");
assert.equal(byT["CCCC.JK"].type, "SPLIT_DICURIGAI");
assert.equal(byT["CCCC.JK"].severity, "high");
// ARA/ARB wajar (+25%) tidak ditandai; +35,1% bukan split → LONJAKAN tinggi
assert.equal(findPriceAnomalies([row("AAAA.JK", "2026-12-14", 1250)], last).length, 0);
a = findPriceAnomalies([row("AAAA.JK", "2026-12-14", 1351)], last);
assert.equal(a[0].type, "LONJAKAN");
assert.equal(a[0].severity, "high");
// rasio 2× (reverse split) dan 10:1
assert.equal(findPriceAnomalies([row("AAAA.JK", "2026-12-14", 2000)], last)[0].type, "SPLIT_DICURIGAI");
assert.equal(findPriceAnomalies([row("AAAA.JK", "2026-12-14", 100)], last)[0].type, "SPLIT_DICURIGAI");
// tanggal lama (≤ tanggal DB) tidak dibandingkan dengan DB; dalam file dibandingkan berurutan
assert.equal(findPriceAnomalies([row("AAAA.JK", "2026-12-10", 500)], last).length, 0);
a = findPriceAnomalies([row("ZZZZ.JK", "2026-12-15", 1000), row("ZZZZ.JK", "2026-12-14", 400), row("ZZZZ.JK", "2026-12-16", 1010)]);
assert.equal(a.length, 1); // 400 → 1000 (×2,5) tidak mirip rasio split yang dikenal → LONJAKAN tinggi
assert.equal(a[0].date, "2026-12-15");
assert.equal(a[0].type, "LONJAKAN");
assert.equal(findPriceAnomalies([]).length, 0);
// saham harga rendah: perubahan ≤ 3 fraksi tidak ditandai (Rp 1 → 2 = +100% tetapi satu tick)
const low = (prev: number, now: number) => findPriceAnomalies([row("GOCP.JK", "2026-12-14", now)], new Map([["GOCP.JK", { date: "2026-12-11", close: prev }]]));
assert.equal(low(1, 2).length, 0);
assert.equal(low(2, 1).length, 0); // turun satu tick
assert.equal(low(2, 4).length, 0); // 2 tick
assert.equal(low(9, 12).length, 0); // tepat 3 tick (+33%)
assert.equal(low(8, 12).length, 1); // 4 tick (+50%) tetap ditandai
assert.equal(low(8, 12)[0].severity, "high");
assert.equal(low(50, 100).length, 1); // 50 tick: bukan efek fraksi, mirip split 2:1
assert.equal(low(50, 100)[0].type, "SPLIT_DICURIGAI");

/* ---- util + validasi */
const mix = sortFlags([
  { ticker: null, date: "2026-12-14", type: "GAP_HARI", severity: "info", message: "", detail: {} },
  { ticker: "A.JK", date: "2026-12-10", type: "LONJAKAN", severity: "high", message: "", detail: {} },
  { ticker: "B.JK", date: "2026-12-14", type: "LONJAKAN", severity: "warn", message: "", detail: {} },
]);
assert.deepEqual(mix.map((x) => x.severity), ["high", "warn", "info"]);
assert.deepEqual(summarizeFlags(mix), { high: 1, warn: 1, info: 1, total: 3 });
const okFlag = { ticker: "bbca", date: "2026-12-14", type: "LONJAKAN", severity: "warn", message: "x".repeat(500), detail: { a: 1, b: "x", c: { z: 1 }, d: NaN } };
const v = validateFlags({ flags: [okFlag] });
assert.ok(v.ok);
if (v.ok) {
  assert.equal(v.value[0].ticker, "BBCA.JK");
  assert.equal(v.value[0].message.length, 300);
  assert.deepEqual(v.value[0].detail, { a: 1, b: "x" }); // nilai non-primitif dibuang
}
for (const bad of [
  null, {}, { flags: "x" }, { flags: [null] },
  { flags: [{ ...okFlag, date: "14/12/2026" }] }, { flags: [{ ...okFlag, type: "HACK" }] },
  { flags: [{ ...okFlag, severity: "critical" }] }, { flags: [{ ...okFlag, ticker: "BB CA;--" }] },
  { flags: new Array(501).fill(okFlag) },
]) assert.equal(validateFlags(bad).ok, false, JSON.stringify(bad)?.slice(0, 60));
const vn = validateFlags({ flags: [{ ...okFlag, ticker: null }] });
assert.ok(vn.ok && vn.value[0].ticker === null);
console.log("quality OK");

/* ---- ringkasan malam: Top Pick dari baris DB, posisi dekat SL */
const ROOT = fileURLToPath(new URL("..", import.meta.url));
const ref = JSON.parse(readFileSync(join(ROOT, "tests", "ref.json"), "utf8"));
const bars: VBar[] = ref.bars.map((b: any, i: number) => ({ ...b, volume: 1_000_000 + (i % 7) * 100_000 }));
const st = supertrend(bars, ST_PERIOD, ST_MULT);
const rd = (v: number | null, n: number) => (v === null ? null : Math.round(v * 10 ** n) / 10 ** n);
function dbRow(e: number, ticker: string, date: string) {
  const m = computeMetrics(bars, st, e)!;
  return {
    ticker, date, trend: m.trend, close: bars[e].close, volume: bars[e].volume, line: rd(m.stLine, 4),
    dist_atr: rd(m.distAtr, 4), rr: rd(m.rr, 4), bars_in_trend: m.barsInTrend, adx: rd(m.adx, 2), above_ema50: m.aboveEma50,
    higher_low: m.higherLow, retrace: rd(m.retrace, 4), vol_ratio: rd(m.volRatio, 4), ret60: rd(m.ret60, 4),
    avg_value20: Math.round(m.avgValue20), atr_pct: rd(m.atrPct, 4), pattern: m.pattern, pattern_age: m.patternAge,
    flips60: m.flips60 ?? null, er30: rd(m.er30 ?? null, 4),
  };
}
// Cari titik yang lolos Top Pick di data referensi supaya ujinya berarti
let found = -1;
for (let e = 100; e < bars.length && found < 0; e++) {
  const r = topPicksFromRows([dbRow(e, "TEST.JK", "2026-12-14")]);
  if (r.picks.length) found = e;
}
if (found >= 0) {
  const r = topPicksFromRows([dbRow(found, "TEST.JK", "2026-12-14"), { ...dbRow(found, "OLD.JK", "2026-12-10") }, { ...dbRow(found, "COMPOSITE.JK", "2026-12-14") }]);
  assert.deepEqual(r.picks.map((p) => p.ticker), ["TEST.JK"]); // tanggal lama dan indeks tidak ikut
  assert.equal(r.date, "2026-12-14");
  assert.ok(r.picks[0].score >= 86);
} else console.log("(peringatan: ref.json tidak punya titik Top Pick; uji positif dilewati)");
assert.deepEqual(topPicksFromRows([]), { date: null, picks: [] });
assert.equal(topPicksFromRows([dbRow(120, "X.JK", "2026-12-14")].map((x) => ({ ...x, volume: 0 }))).picks.length, 0);

const near = positionsNearSl(
  [
    { ticker: "AAA.JK", sl_installed: 920, buy_price: 1000 },
    { ticker: "BBB.JK", sl_installed: 920, buy_price: 1000 },
    { ticker: "CCC.JK", sl_installed: 920, buy_price: 1000 },
    { ticker: "DDD.JK", sl_installed: null, buy_price: 1000 },
    { ticker: "EEE.JK", sl_installed: 920, buy_price: 1000 }, // tidak ada harga
  ],
  new Map([["AAA.JK", 930], ["BBB.JK", 915], ["CCC.JK", 1000], ["DDD.JK", 900]])
);
assert.deepEqual(near.map((x) => [x.ticker, x.hit]), [["BBB.JK", true], ["AAA.JK", false]]);
let sum = summarizeNight({ date: "2026-12-14", tickers: 1083, picks: [{ ticker: "BBCA.JK", score: 91 }], flags: [], nearSl: [] });
assert.equal(sum.level, "ok");
assert.match(sum.lines.join("\n"), /1 Top Pick: BBCA \(91\)/);
sum = summarizeNight({ date: "2026-12-14", tickers: 10, picks: [], flags: [{ ...okFlag, severity: "high" } as any], nearSl: null });
assert.equal(sum.level, "high");
assert.ok(!sum.lines.some((l) => /posisi/.test(l))); // nearSl null → baris posisi tidak ditampilkan
sum = summarizeNight({ date: null, tickers: 0, picks: [], flags: [], nearSl: [{ ticker: "BBB.JK", hit: true }] });
assert.equal(sum.level, "high");
assert.match(sum.lines.join("\n"), /1 sudah di bawah: BBB/);
console.log("pipeline OK");
