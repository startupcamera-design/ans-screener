// Kasus tepi parser CSV harian (src/lib/csv.ts): ticker, tanggal, baris, header, duplikat.
import assert from "node:assert/strict";
import { INDEX_TICKER } from "../src/lib/config.ts";
import { checkHeaders, dedupe, EXPECTED_HEADERS, normalizeTicker, parseDate, validateRow, type PriceRow } from "../src/lib/csv.ts";

/* ---- ticker */
for (const [raw, want] of [
  ["BBCA", "BBCA.JK"], [" bbca ", "BBCA.JK"], ["BBCA.JK", "BBCA.JK"], ["bbca.jk", "BBCA.JK"], ["MPIX-W", "MPIX-W.JK"],
  ["COMPOSITE", INDEX_TICKER], // baris IHSG di CSV harus dipetakan ke ticker indeks yang dipakai aplikasi
  ["A", "A.JK"], ["A".repeat(12), "A".repeat(12) + ".JK"], ["7203", "7203.JK"],
] as [string, string][]) assert.equal(normalizeTicker(raw), want, raw);
for (const raw of ["", "   ", "BB CA", "-BBCA", "BBCA.JKT", ".JK", "A".repeat(13), "BBCA;DROP", "BB/CA", "BBCA.JK.JK"]) assert.equal(normalizeTicker(raw), null, JSON.stringify(raw));
assert.equal(normalizeTicker(undefined as unknown as string), null);

/* ---- tanggal */
for (const [raw, want] of [
  ["17/11/2026", "2026-11-17"], ["1/2/2026", "2026-02-01"], ["12/06/2025 9:02:00", "2025-06-12"], ["2026-11-17", "2026-11-17"],
  ["2026-2-3", "2026-02-03"], ["2026-11-17 00:00:00", "2026-11-17"], ["2026-11-17T09:00:00", "2026-11-17"], ["29/02/2028", "2028-02-29"],
  ["  17/11/2026  ", "2026-11-17"],
] as [string, string][]) assert.equal(parseDate(raw), want, raw);
for (const raw of ["", "abc", "29/02/2026", "31/04/2026", "00/01/2026", "13/13/2026", "32/01/2026", "17-11-2026", "2026/11/17", "11/17/2026", "2026-13-01"]) assert.equal(parseDate(raw), null, JSON.stringify(raw));
assert.equal(parseDate(undefined as unknown as string), null);

/* ---- baris */
const base = { Ticker: "bbca", "Date/Time": "17/11/2026", Open: "100", High: "110", Low: "95", Close: "105", "Volume(Unit)": "1234.6" };
let r = validateRow(base);
assert.equal(r.status, "ok");
if (r.status === "ok") assert.deepEqual(r.row, { ticker: "BBCA.JK", date: "2026-11-17", open: 100, high: 110, low: 95, close: 105, volume: 1235 });
r = validateRow({ ...base, "Volume(Unit)": "" });
assert.equal(r.status, "ok");
if (r.status === "ok") assert.equal(r.row.volume, 0); // volume kosong → 0
const errs: [Record<string, unknown>, RegExp][] = [
  [{ ...base, Ticker: "BB CA" }, /Ticker tidak valid/],
  [{ ...base, "Date/Time": "31/02/2026" }, /Tanggal tidak valid/],
  [{ ...base, Low: "0" }, /harga <= 0/],
  [{ ...base, Low: "-1" }, /harga <= 0/],
  [{ ...base, High: "90" }, /High < Low/],
  [{ ...base, Open: "120" }, /di luar rentang/],
  [{ ...base, Close: "90" }, /di luar rentang/],
  [{ ...base, Close: "" }, /tidak lengkap/], // sebagian OHLC kosong = error, bukan skip
  [{ ...base, Open: "abc" }, /tidak lengkap/],
  [{ ...base, Open: "1.234,5" }, /tidak lengkap/], // format Indonesia ditolak
  [{ ...base, "Volume(Unit)": "-5" }, /volume tidak valid/],
  [{ ...base, "Volume(Unit)": "abc" }, /volume tidak valid/],
];
for (const [row, re] of errs) {
  const x = validateRow(row);
  assert.equal(x.status, "error", JSON.stringify(row));
  if (x.status === "error") assert.match(x.reason, re);
}
// semua OHLC kosong = saham disuspensi → dilewati
assert.equal(validateRow({ ...base, Open: "", High: "", Low: "", Close: "" }).status, "skipped");
assert.equal(validateRow({ ...base, Open: " ", High: null, Low: undefined, Close: "" }).status, "skipped");
// harga sama (open=high=low=close) sah
assert.equal(validateRow({ ...base, Open: "50", High: "50", Low: "50", Close: "50" }).status, "ok");
// baris indeks
const idx = validateRow({ ...base, Ticker: "COMPOSITE" });
assert.equal(idx.status === "ok" && idx.row.ticker, INDEX_TICKER);

/* ---- header */
assert.equal(checkHeaders([...EXPECTED_HEADERS]), null);
assert.equal(checkHeaders(["\uFEFFTicker", ...EXPECTED_HEADERS.slice(1)]), null); // BOM dari Excel
assert.equal(checkHeaders([" Ticker ", ...EXPECTED_HEADERS.slice(1)]), null);
assert.equal(checkHeaders(["Ticker", "Date/Time", "Open"]), "Kolom hilang: High, Low, Close, Volume(Unit)");
assert.match(checkHeaders(undefined) ?? "", /Kolom hilang: Ticker/);
assert.equal(checkHeaders([...EXPECTED_HEADERS, "Extra"]), null); // kolom tambahan tidak masalah

/* ---- dedupe */
const row = (ticker: string, date: string, close: number): PriceRow => ({ ticker, date, open: close, high: close, low: close, close, volume: 1 });
const d = dedupe([row("A.JK", "2026-01-01", 1), row("B.JK", "2026-01-01", 5), row("A.JK", "2026-01-01", 2), row("A.JK", "2026-01-02", 3)]);
assert.equal(d.length, 3);
assert.equal(d.find((x) => x.ticker === "A.JK" && x.date === "2026-01-01")!.close, 2); // baris terakhir menang
assert.equal(dedupe([]).length, 0);
console.log("csv OK");
