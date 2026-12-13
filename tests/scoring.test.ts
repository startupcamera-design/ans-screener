// Sifat-sifat skor (src/lib/scoring.ts): batas, monotonisitas, penalti struktural, kelayakan. Tahan terhadap perubahan bobot kecil
// (tidak mengunci angka persis; angka persis dikunci oleh tests/golden.test.ts).
import assert from "node:assert/strict";
import { MIN_AVG_VALUE, WEIGHTS } from "../src/lib/config.ts";
import type { Metrics } from "../src/lib/metrics.ts";
import { percentileMap, scoreMetrics } from "../src/lib/scoring.ts";

// Kandidat "ideal": semua komponen berbobot > 0 bernilai penuh dan tanpa penalti.
const ideal: Metrics = {
  trend: 1, distAtr: 1, rr: 3, barsInTrend: 10, adx: 30, aboveEma50: true, higherLow: true, retrace: 0.1, volRatio: 0.6,
  ret60: 0.2, avgValue20: 5e9, atrPct: 3, pattern: null, patternAge: null, stLine: 950, slRiskPct: -5, flips60: 0, er30: 0.5,
};
const total = (o: Partial<Metrics>, rs: number | null = 0.5) => scoreMetrics({ ...ideal, ...o }, rs).total;
const mult = (o: Partial<Metrics>) => scoreMetrics({ ...ideal, ...o }, 0.5).penaltyMultiplier;

/* ---- bobot dan kandidat ideal */
assert.equal((Object.values(WEIGHTS) as number[]).reduce((a, b) => a + b, 0), 100);
const best = scoreMetrics(ideal, 0.5);
assert.equal(best.total, 100);
assert.equal(best.rawTotal, 100);
assert.equal(best.penaltyMultiplier, 1);
assert.deepEqual(best.penalties, []);
assert.ok(best.eligible && best.reason === null);

/* ---- batas: bilangan bulat 0..100, penalti hanya menurunkan */
const grid: Partial<Metrics>[] = [];
for (const distAtr of [null, 0, 0.3, 1, 3, 6]) for (const aboveEma50 of [true, false, null]) for (const flips60 of [null, 0, 3, 5, 8])
  for (const er30 of [null, 0.05, 0.5]) for (const ret60 of [null, -0.1, 0.05, 0.3]) grid.push({ distAtr, aboveEma50, flips60, er30, ret60, adx: 12, retrace: 0.6, volRatio: 1.5, barsInTrend: 1 });
for (const g of grid) {
  const r = scoreMetrics({ ...ideal, ...g }, null);
  assert.ok(Number.isInteger(r.total) && r.total >= 0 && r.total <= 100, JSON.stringify(g));
  assert.ok(r.total <= r.rawTotal, "penalti tidak boleh menaikkan skor: " + JSON.stringify(g));
  assert.ok(r.penaltyMultiplier > 0 && r.penaltyMultiplier <= 1);
}

/* ---- monotonisitas kedekatan ke garis: naik 0,2→0,5; datar 0,5→2; turun 2→4; nol di ≥ 4 */
const t = (d: number) => total({ distAtr: d });
assert.ok(t(0.2) < t(0.35) && t(0.35) < t(0.5));
assert.equal(t(0.5), t(1));
assert.equal(t(1), t(2));
assert.ok(t(2) > t(3) && t(3) > t(4));
assert.equal(t(4), t(5));
assert.ok(total({ distAtr: null }) <= t(0.2));

/* ---- komponen berbobot: koreksi dalam, volume tinggi, umur tren muda menurunkan skor */
assert.ok(total({ retrace: 0.5 }) < total({ retrace: 0.15 }));
assert.ok(total({ volRatio: 1.3 }) < total({ volRatio: 0.8 }));
assert.ok(total({ barsInTrend: 1 }) < total({ barsInTrend: 5 }));
assert.equal(total({ barsInTrend: 5 }), total({ barsInTrend: 40 }));
assert.ok(total({ barsInTrend: 41 }) < total({ barsInTrend: 40 }));
assert.ok(total({ higherLow: false }) < total({ higherLow: true }));

/* ---- bobot 0 → faktor tersebut tidak mengubah skor (rr, candle, kekuatan relatif) */
assert.equal(WEIGHTS.rr, 0);
assert.equal(WEIGHTS.candle, 0);
assert.equal(WEIGHTS.relStrength, 0);
assert.equal(total({ rr: 0 }), total({ rr: 3 }));
assert.equal(total({ pattern: "Hammer", patternAge: 0 }), total({ pattern: null, patternAge: null }));
assert.equal(total({}, 0), total({}, 1));

/* ---- penalti struktural (Varian D) */
assert.equal(mult({}), 1);
assert.equal(mult({ aboveEma50: false }), 0.88);
assert.equal(mult({ ret60: -0.01 }), 0.92);
assert.equal(mult({ ret60: 0 }), 0.92);
assert.equal(mult({ flips60: 3 }), 1);
assert.equal(mult({ flips60: 4 }), 0.93);
assert.equal(mult({ flips60: 5 }), 0.85);
assert.equal(mult({ flips60: 6 }), 0.75);
assert.equal(mult({ flips60: 12 }), 0.75);
// kombinasi mengalikan penalti
assert.equal(mult({ aboveEma50: false, flips60: 6 }), 0.66);
// data flag lama (tanpa flips60/er30) tidak crash dan tidak terkena penalti whipsaw/sideways
assert.equal(mult({ flips60: undefined, er30: undefined }), 1);
assert.equal(mult({ flips60: null, er30: null }), 1);
// ER rendah: penalti sideways bila BUKAN "healthy uptrend base" (di atas EMA50, ret60 ≥ +8%, flips ≤ 2)
assert.equal(mult({ er30: 0.1, ret60: 0.2, flips60: 0 }), 1); // base sehat: dikecualikan
assert.equal(mult({ er30: 0.1, ret60: 0.05, flips60: 0 }), 0.9); // bukan base: kena
assert.equal(mult({ er30: 0.1, ret60: 0.2, flips60: 3 }), 0.9); // flips 3 > 2: bukan base
assert.equal(mult({ er30: 0.18, ret60: 0.05 }), 1); // batas 0,18 tidak dihukum
assert.ok(scoreMetrics({ ...ideal, aboveEma50: false }, 0.5).penalties.some((p) => /EMA50/.test(p)));

/* ---- kelayakan (filter keras) */
let r = scoreMetrics({ ...ideal, trend: -1, distAtr: null, rr: null }, 0.5);
assert.equal(r.eligible, false);
assert.equal(r.reason, "Tren bearish");
r = scoreMetrics({ ...ideal, avgValue20: MIN_AVG_VALUE - 1 }, 0.5);
assert.equal(r.eligible, false);
assert.equal(r.reason, "Likuiditas di bawah batas");
assert.equal(scoreMetrics({ ...ideal, avgValue20: MIN_AVG_VALUE }, 0.5).eligible, true); // tepat di batas lolos
assert.equal(scoreMetrics({ ...ideal, avgValue20: 1e6 }, 0.5, 1e5).eligible, true); // ambang bisa diganti

/* ---- persentil */
const pm = percentileMap([{ key: "a", value: 10 }, { key: "b", value: 20 }, { key: "c", value: 30 }, { key: "d", value: null }]);
assert.deepEqual([pm.get("a"), pm.get("b"), pm.get("c"), pm.has("d")], [0, 0.5, 1, false]);
assert.equal(percentileMap([{ key: "solo", value: 5 }]).get("solo"), 0.5);
assert.equal(percentileMap([]).size, 0);
const tied = percentileMap([{ key: "a", value: 1 }, { key: "b", value: 1 }, { key: "c", value: 2 }]);
assert.equal(tied.get("a"), tied.get("b")); // nilai sama → persentil sama
assert.ok((tied.get("c") as number) > (tied.get("a") as number));
console.log("scoring OK");
