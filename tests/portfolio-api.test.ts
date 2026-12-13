// Validasi masukan /api/portfolio (src/lib/portfolio-api.ts): menolak data berbahaya/tidak wajar sebelum menyentuh database.
import assert from "node:assert/strict";
import { isUuid, toPositionRow, validateClose, validateNewPosition, validateSlUpdate } from "../src/lib/portfolio-api.ts";

const now = new Date("2026-12-14T03:00:00Z");
const ok = (r: any) => (assert.equal(r.ok, true, r.error), r.value);
const err = (r: any) => (assert.equal(r.ok, false, "seharusnya ditolak"), r.error as string);

/* ---- posisi baru */
const good = { ticker: "bbca", buyDate: "2026-12-12", buyPrice: "9.250", lots: 10 };
assert.equal(err(validateNewPosition({ ...good, buyPrice: "9.250,5" }, now)), "Harga beli tidak valid"); // format Indonesia ditolak; klien mengirim angka hasil parse
let v = ok(validateNewPosition({ ...good, buyPrice: 9250 }, now));
assert.deepEqual(v, { ticker: "BBCA.JK", buy_date: "2026-12-12", buy_price: 9250, lots: 10, sl_installed: null, notes: null, status: "OPEN" });
v = ok(validateNewPosition({ ...good, buyPrice: 9250, slInstalled: 8510, notes: "  catatan  " }, now));
assert.equal(v.sl_installed, 8510);
assert.equal(v.notes, "catatan");
assert.equal(ok(validateNewPosition({ ...good, buyPrice: "9250", lots: "3" }, now)).lots, 3); // angka dalam string diterima
assert.equal(ok(validateNewPosition({ ...good, buyPrice: 9250, slInstalled: "" }, now)).sl_installed, null);
assert.equal(ok(validateNewPosition({ ...good, buyPrice: 9250, notes: "x".repeat(900) }, now)).notes!.length, 500);

for (const [patch, msg] of [
  [{ ticker: "" }, "Ticker tidak valid"],
  [{ ticker: "BB CA;drop table" }, "Ticker tidak valid"],
  [{ buyDate: "2026-13-40" }, "Tanggal beli tidak valid (format yyyy-mm-dd)"],
  [{ buyDate: "12/12/2026" }, "Tanggal beli tidak valid (format yyyy-mm-dd)"],
  [{ buyDate: "2026-12-30" }, "Tanggal tidak boleh di masa depan."],
  [{ buyDate: "1999-01-01" }, "Tanggal tidak wajar."],
  [{ buyPrice: 0 }, "Harga beli tidak valid"],
  [{ buyPrice: -5 }, "Harga beli tidak valid"],
  [{ buyPrice: Infinity }, "Harga beli tidak valid"],
  [{ buyPrice: 1e9 }, "Harga beli tidak valid"],
  [{ lots: 0 }, "Jumlah lot tidak valid"],
  [{ lots: 1.5 }, "Jumlah lot tidak valid"],
  [{ lots: 1e9 }, "Jumlah lot tidak valid"],
  [{ slInstalled: -1 }, "Harga SL terpasang tidak valid"],
  [{ slInstalled: "abc" }, "Harga SL terpasang tidak valid"],
] as [Record<string, unknown>, string][]) {
  assert.equal(err(validateNewPosition({ ...good, buyPrice: 9250, ...patch }, now)), msg, JSON.stringify(patch));
}
assert.equal(err(validateNewPosition(null, now)), "Body tidak valid");
assert.equal(err(validateNewPosition("x", now)), "Body tidak valid");
// besok (selisih zona waktu WIB) masih diterima
assert.equal(ok(validateNewPosition({ ...good, buyPrice: 9250, buyDate: "2026-12-15" }, now)).buy_date, "2026-12-15");

/* ---- ubah SL */
const id = "123e4567-e89b-42d3-a456-426614174000";
assert.equal(isUuid(id), true);
for (const x of ["", "123", "'; drop table portfolio_positions;--", null, undefined, 5]) assert.equal(isUuid(x), false);
assert.deepEqual(ok(validateSlUpdate({ id, slInstalled: 920 })), { id, sl_installed: 920 });
assert.equal(err(validateSlUpdate({ id: "x", slInstalled: 920 })), "ID posisi tidak valid");
assert.equal(err(validateSlUpdate({ id, slInstalled: 0 })), "Harga SL tidak valid");
assert.equal(err(validateSlUpdate({ id })), "Harga SL tidak valid");

/* ---- tutup posisi */
const close = { sellDate: "2026-12-14", sellPrice: 9900, exitReason: "TAKE_PROFIT" };
assert.deepEqual(ok(validateClose(close, "2026-12-01", now)), { status: "CLOSED", sell_date: "2026-12-14", sell_price: 9900, exit_reason: "TAKE_PROFIT" });
assert.match(err(validateClose({ ...close, sellDate: "2026-11-30" }, "2026-12-01", now)), /lebih awal dari tanggal beli/);
assert.equal(ok(validateClose({ ...close, sellDate: "2026-12-01" }, "2026-12-01", now)).sell_date, "2026-12-01"); // hari yang sama boleh
assert.equal(err(validateClose({ ...close, exitReason: "KABUR" }, "2026-12-01", now)), "Alasan keluar tidak valid");
assert.equal(err(validateClose({ ...close, sellPrice: 0 }, "2026-12-01", now)), "Harga jual tidak valid");
assert.equal(err(validateClose({ ...close, sellDate: "2027-02-01" }, "2026-12-01", now)), "Tanggal tidak boleh di masa depan.");
assert.equal(err(validateClose(undefined, "2026-12-01", now)), "Data penutupan tidak valid");
for (const r of ["AUTO_SL", "SIGNAL_EXIT", "TIME_STOP", "TAKE_PROFIT", "MANUAL"]) assert.equal(ok(validateClose({ ...close, exitReason: r }, "2026-12-01", now)).exit_reason, r);

/* ---- pemetaan baris DB */
const row = toPositionRow({
  id, ticker: "BBCA.JK", buy_date: "2026-12-01", buy_price: "9250.0000", lots: "10", sl_installed: null, notes: null,
  status: "OPEN", sell_date: null, sell_price: null, exit_reason: null, created_at: "x",
});
assert.deepEqual(row, {
  id, ticker: "BBCA.JK", buy_date: "2026-12-01", buy_price: 9250, lots: 10, sl_installed: null, notes: null,
  status: "OPEN", sell_date: null, sell_price: null, exit_reason: null,
});
assert.equal(toPositionRow({ ...row, sl_installed: "8510.0000", sell_price: "9900" }).sl_installed, 8510);
console.log("portfolio-api OK");
