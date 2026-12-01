// Jalankan: node --experimental-strip-types --import ./tests/register.mjs tests/valuation.test.ts
import assert from "node:assert/strict";
import { barX, describe, parsePrice, validateLevels, zoneOf, roundTick, daysSince, type Levels } from "../src/lib/valuation.ts";

const L: Levels = { veryUnder: 700, under: 850, fair: 1000, over: 1150, veryOver: 1300 };

// zona (batas atas termasuk)
const z = (p: number) => zoneOf(p, L);
assert.deepEqual([600, 700, 701, 850, 851, 1000, 1001, 1150, 1151, 1300, 1301].map(z), [0, 0, 1, 1, 2, 2, 3, 3, 4, 4, 5]);

// contoh dari permintaan: di bawah wajar, berapa % di bawah wajar dan berapa % di atas under value
const d = describe(900, L);
assert.equal(d.zone, 2);
assert.equal(d.label, "Di bawah nilai wajar");
assert.equal(d.above?.key, "fair");
assert.equal(d.below?.key, "under");
assert.ok(Math.abs(d.above!.pct - (900 / 1000 - 1)) < 1e-12); // -10%
assert.ok(Math.abs(d.below!.pct - (900 / 850 - 1)) < 1e-12); // +5,88%
assert.equal(d.text, "10,0% di bawah nilai wajar · 5,9% di atas under value");
assert.ok(Math.abs(d.mos - 0.1) < 1e-12);
assert.ok(Math.abs(d.toFair - (1000 / 900 - 1)) < 1e-12);

// tepi: di bawah level terendah / di atas level tertinggi
const lo = describe(500, L);
assert.equal(lo.below, null);
assert.equal(lo.above?.key, "veryUnder");
assert.equal(lo.text, "28,6% di bawah sangat under value");
const hi = describe(1500, L);
assert.equal(hi.above, null);
assert.equal(hi.below?.key, "veryOver");
assert.equal(hi.zone, 5);

// posisi bar: level jatuh di 10/30/50/70/90, monoton, dalam 0..100
assert.equal(barX(700, L), 10);
assert.equal(barX(850, L), 30);
assert.equal(barX(1000, L), 50);
assert.equal(barX(1150, L), 70);
assert.equal(barX(1300, L), 90);
assert.equal(barX(925, L), 40);
let prev = -1;
for (let p = 1; p < 5000; p += 7) {
  const x = barX(p, L);
  assert.ok(x >= 1 && x <= 99 && x >= prev);
  prev = x;
}

// validasi
assert.equal(validateLevels(L), null);
assert.match(validateLevels({ ...L, under: 700 })!, /harus lebih kecil/);
assert.match(validateLevels({ ...L, fair: 0 })!, /lebih dari 0/);
assert.match(validateLevels({ ...L, over: NaN })!, /angka/);
assert.match(validateLevels({ veryUnder: 1, under: 2, fair: 3, over: 4 })!, /Sangat over value/);

// input harga gaya Indonesia
assert.equal(parsePrice("1.250"), 1250);
assert.equal(parsePrice("Rp 9.250,5"), 9250.5);
assert.equal(parsePrice("  "), null);
assert.equal(parsePrice("abc"), null);
assert.equal(parsePrice("0"), null);

assert.equal(roundTick(4251), 4250); // tick 10 di 2.000-5.000

assert.equal(daysSince("2026-11-01", new Date(Date.UTC(2026, 11, 1))), 30);
console.log("valuation OK");
