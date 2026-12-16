// Jurnal transaksi nyata (src/lib/journal.ts).
import assert from "node:assert/strict";
import { FEE_BUY, FEE_SELL } from "../src/lib/forward.ts";
import { actualPnlPct, actualPnlRp, closedTrades, matchSim, rMultiple, summarizeJournal, type JPosition, type JSim } from "../src/lib/journal.ts";

const near = (a: number | null, b: number, tol: number, msg = "") => assert.ok(a !== null && Math.abs(a - b) <= tol, `${msg} ${a} vs ${b}`);

/* ---- hitungan dasar (konvensi sama dengan backtest) */
near(actualPnlPct(1000, 1000), ((1 - FEE_SELL) / (1 + FEE_BUY) - 1) * 100, 1e-9); // impas harga = rugi biaya ±0,4%
near(actualPnlPct(1000, 1100), ((1100 * (1 - FEE_SELL)) / (1000 * (1 + FEE_BUY)) - 1) * 100, 1e-9);
near(actualPnlRp({ buy_price: 1000, sell_price: 1100, lots: 10 }), 10 * 100 * (1100 * (1 - FEE_SELL) - 1000 * (1 + FEE_BUY)), 1e-6);
near(rMultiple(-8), -1, 1e-12);
near(rMultiple(16), 2, 1e-12);

/* ---- pencocokan simulasi */
const sim = (o: Partial<JSim> = {}): JSim => ({
  ticker: "BBCA.JK", signal_date: "2026-12-09", signal_score: 90, status: "DONE", entry_date: "2026-12-10", entry_price: 1000, exit_date: "2026-12-16",
  exit_price: 1100, exit_reason: "BEARISH_FLIP", pnl_pct: 9.5, ...o,
});
const pos = (o: Partial<JPosition> = {}): JPosition => ({
  id: "p1", ticker: "BBCA.JK", buy_date: "2026-12-10", buy_price: 1005, lots: 10, sl_installed: 925, status: "CLOSED", sell_date: "2026-12-16", sell_price: 1090, exit_reason: "SIGNAL_EXIT", ...o,
});
assert.equal(matchSim(pos(), [sim()])?.signal_date, "2026-12-09");
assert.equal(matchSim(pos({ buy_date: "2026-12-12" }), [sim()]) !== null, true); // 2 hari selisih: masih cocok
assert.equal(matchSim(pos({ buy_date: "2026-12-20" }), [sim()]), null); // terlalu jauh
assert.equal(matchSim(pos({ ticker: "TLKM.JK" }), [sim()]), null);
assert.equal(matchSim(pos(), [sim({ entry_date: null })]), null); // sinyal tidak jadi dieksekusi
// dua kandidat: pilih yang tanggal entry-nya paling dekat
assert.equal(matchSim(pos(), [sim({ entry_date: "2026-12-12", signal_date: "A" }), sim({ entry_date: "2026-12-10", signal_date: "B" })])?.signal_date, "B");

/* ---- transaksi tertutup */
const ts = closedTrades(
  [
    pos(),
    pos({ id: "p2", ticker: "TLKM.JK", buy_price: 3000, sell_price: 2760, sell_date: "2026-12-12", exit_reason: "AUTO_SL", sl_installed: 2760 }), // tanpa sinyal
    pos({ id: "p3", status: "OPEN", sell_date: null, sell_price: null }), // terbuka: diabaikan
    pos({ id: "p4", ticker: "ASII.JK", sl_installed: null, exit_reason: "MANUAL", sell_date: "2026-12-11", buy_price: 5000, sell_price: 5100 }),
    pos({ id: "p5", ticker: "UNVR.JK", buy_price: 1000, sl_installed: 850, sell_price: 900, exit_reason: "AUTO_SL" }), // SL 850 lebih jauh dari −8% (920)
  ],
  [sim()]
);
assert.equal(ts.length, 4);
assert.deepEqual(ts.map((t) => t.id), ["p4", "p2", "p1", "p5"]); // urut tanggal jual (11, 12, 16 Des) lalu ticker (BBCA < UNVR)
const t1 = ts.find((t) => t.id === "p1")!;
near(t1.pnlPct, actualPnlPct(1005, 1090), 1e-9);
near(t1.entrySlipPct, (1005 / 1000 - 1) * 100, 1e-9); // beli 0,5% lebih mahal dari open simulasi
near(t1.simPnlPct, 9.5, 1e-9);
near(t1.gapPct, actualPnlPct(1005, 1090) - 9.5, 1e-9);
assert.equal(t1.holdDays, 6);
assert.equal(t1.slMissing, false);
assert.equal(t1.slTooWide, false);
const t2 = ts.find((t) => t.id === "p2")!;
assert.equal(t2.sim, null);
assert.equal(t2.gapPct, null);
assert.equal(t2.entrySlipPct, null);
assert.equal(ts.find((t) => t.id === "p4")!.slMissing, true);
assert.equal(ts.find((t) => t.id === "p4")!.manualExit, true);
assert.equal(ts.find((t) => t.id === "p5")!.slTooWide, true);
// simulasi belum selesai → tidak ada pembanding hasil, tetapi slip entry tetap dihitung
const open = closedTrades([pos()], [sim({ status: "OPEN", pnl_pct: null })])[0];
assert.equal(open.simPnlPct, null);
assert.equal(open.gapPct, null);
near(open.entrySlipPct, 0.5, 1e-9);

/* ---- ringkasan */
const sm = summarizeJournal(ts);
assert.equal(sm.n, 4);
assert.equal(sm.matched, 1);
assert.equal(sm.withSimResult, 1);
near(sm.totalRp, ts.reduce((s, t) => s + t.pnlRp, 0), 1e-6);
near(sm.manualPct, 25, 1e-9);
assert.deepEqual([sm.slMissingN, sm.slTooWideN], [1, 1]);
assert.equal(sm.byReason.reduce((s, r) => s + r.n, 0), 4);
assert.deepEqual(sm.equity.map((e) => e[0]), ["2026-12-11", "2026-12-12", "2026-12-16"]); // dua transaksi 16 Des digabung
near(sm.equity[sm.equity.length - 1][1], sm.totalRp, 1e-6);
assert.equal(summarizeJournal([]).avgR, null);
assert.deepEqual(summarizeJournal([]).equity, []);
console.log("journal OK");
