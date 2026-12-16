// Jurnal transaksi NYATA (Fase 7): hasil posisi yang kamu tutup di Portofolio, dibandingkan dengan simulasi sinyal yang sama
// (signal_outcomes) dan dengan backtest. Fungsi murni, diuji di tests/journal.test.ts. Tanpa tabel baru.
import { FEE_BUY, FEE_SELL } from "./forward";
import { CHAMPION } from "./variants";
import { calcHardSlPrice } from "./sop";

export type JPosition = {
  id: string;
  ticker: string;
  buy_date: string;
  buy_price: number;
  lots: number;
  sl_installed: number | null;
  status: "OPEN" | "CLOSED";
  sell_date: string | null;
  sell_price: number | null;
  exit_reason: string | null;
};

export type JSim = {
  ticker: string;
  signal_date: string;
  signal_score: number;
  status: string;
  entry_date: string | null;
  entry_price: number | null;
  exit_date: string | null;
  exit_price: number | null;
  exit_reason: string | null;
  pnl_pct: number | null;
};

/** P&L % bersih setelah biaya (konvensi yang sama dengan backtest dan simulator forward). */
export function actualPnlPct(buy: number, sell: number, feeBuy = FEE_BUY, feeSell = FEE_SELL): number {
  return ((sell * (1 - feeSell)) / (buy * (1 + feeBuy)) - 1) * 100;
}

/** P&L Rupiah bersih (1 lot = 100 lembar). */
export function actualPnlRp(p: { buy_price: number; sell_price: number; lots: number }, feeBuy = FEE_BUY, feeSell = FEE_SELL): number {
  return p.lots * 100 * (p.sell_price * (1 - feeSell) - p.buy_price * (1 + feeBuy));
}

/** Kelipatan risiko awal (R): P&L % dibagi risiko stop keras awal (−8% dari harga beli menurut aturan champion). */
export function rMultiple(pnlPct: number, hardSlPct = CHAMPION.params.exit.hardSlPct): number {
  return pnlPct / hardSlPct;
}

const dayDiff = (a: string, b: string) => Math.abs(Date.parse(`${a}T00:00:00Z`) - Date.parse(`${b}T00:00:00Z`)) / 86_400_000;

/** Cari simulasi sinyal untuk posisi: ticker sama dan tanggal entry simulasi paling dekat dengan tanggal beli (maks 3 hari kalender). */
export function matchSim(pos: JPosition, sims: JSim[]): JSim | null {
  let best: JSim | null = null;
  let bestD = Infinity;
  for (const s of sims) {
    if (s.ticker !== pos.ticker || !s.entry_date) continue;
    const d = dayDiff(s.entry_date, pos.buy_date);
    if (d <= 3 && d < bestD) {
      best = s;
      bestD = d;
    }
  }
  return best;
}

export type ClosedTrade = {
  id: string;
  ticker: string;
  buyDate: string;
  buyPrice: number;
  sellDate: string;
  sellPrice: number;
  lots: number;
  reason: string | null;
  pnlPct: number;
  pnlRp: number;
  r: number;
  holdDays: number;
  sim: JSim | null;
  entrySlipPct: number | null; // harga beli nyata vs open simulasi (positif = beli lebih mahal)
  simPnlPct: number | null; // hasil simulasi sinyal yang sama (hanya bila simulasi sudah selesai)
  gapPct: number | null; // nyata − simulasi, poin persen (negatif = hasil nyata lebih buruk)
  slMissing: boolean; // tidak ada SL terpasang
  slTooWide: boolean; // SL terpasang lebih jauh dari stop keras −8%
  manualExit: boolean;
};

export function closedTrades(positions: JPosition[], sims: JSim[]): ClosedTrade[] {
  const out: ClosedTrade[] = [];
  for (const p of positions) {
    if (p.status !== "CLOSED" || p.sell_price === null || p.sell_date === null) continue;
    const pnlPct = actualPnlPct(p.buy_price, p.sell_price);
    const sim = matchSim(p, sims);
    const simPnl = sim && sim.status === "DONE" && sim.pnl_pct !== null ? Number(sim.pnl_pct) : null;
    out.push({
      id: p.id, ticker: p.ticker, buyDate: p.buy_date, buyPrice: p.buy_price, sellDate: p.sell_date, sellPrice: p.sell_price, lots: p.lots,
      reason: p.exit_reason, pnlPct, pnlRp: actualPnlRp({ buy_price: p.buy_price, sell_price: p.sell_price, lots: p.lots }), r: rMultiple(pnlPct),
      holdDays: Math.round(dayDiff(p.sell_date, p.buy_date)), sim,
      entrySlipPct: sim && sim.entry_price ? (p.buy_price / Number(sim.entry_price) - 1) * 100 : null,
      simPnlPct: simPnl, gapPct: simPnl === null ? null : pnlPct - simPnl,
      slMissing: p.sl_installed === null || p.sl_installed <= 0,
      slTooWide: p.sl_installed !== null && p.sl_installed > 0 && p.sl_installed < calcHardSlPrice(p.buy_price),
      manualExit: p.exit_reason === "MANUAL",
    });
  }
  return out.sort((a, b) => (a.sellDate < b.sellDate ? -1 : a.sellDate > b.sellDate ? 1 : a.ticker < b.ticker ? -1 : 1));
}

const mean = (a: number[]) => a.reduce((s, x) => s + x, 0) / a.length;

export type JournalSummary = {
  n: number;
  matched: number; // punya simulasi sinyal
  withSimResult: number; // simulasi sudah selesai (bisa dibandingkan)
  totalRp: number;
  avgR: number | null;
  avgSlipPct: number | null;
  avgGapPct: number | null;
  manualPct: number | null;
  slMissingN: number;
  slTooWideN: number;
  byReason: { reason: string; n: number; avgPct: number }[];
  equity: [string, number][]; // kumulatif P&L Rp menurut tanggal jual
};

export function summarizeJournal(trades: ClosedTrade[]): JournalSummary {
  const slip = trades.filter((t) => t.entrySlipPct !== null).map((t) => t.entrySlipPct as number);
  const gap = trades.filter((t) => t.gapPct !== null).map((t) => t.gapPct as number);
  const reasons = new Map<string, number[]>();
  for (const t of trades) {
    const k = t.reason ?? "–";
    (reasons.get(k) ?? reasons.set(k, []).get(k)!).push(t.pnlPct);
  }
  let cum = 0;
  const equity: [string, number][] = [];
  for (const t of trades) {
    cum += t.pnlRp;
    if (equity.length && equity[equity.length - 1][0] === t.sellDate) equity[equity.length - 1][1] = cum;
    else equity.push([t.sellDate, cum]);
  }
  return {
    n: trades.length,
    matched: trades.filter((t) => t.sim !== null).length,
    withSimResult: gap.length,
    totalRp: trades.reduce((s, t) => s + t.pnlRp, 0),
    avgR: trades.length ? mean(trades.map((t) => t.r)) : null,
    avgSlipPct: slip.length ? mean(slip) : null,
    avgGapPct: gap.length ? mean(gap) : null,
    manualPct: trades.length ? (trades.filter((t) => t.manualExit).length / trades.length) * 100 : null,
    slMissingN: trades.filter((t) => t.slMissing).length,
    slTooWideN: trades.filter((t) => t.slTooWide).length,
    byReason: [...reasons].map(([reason, v]) => ({ reason, n: v.length, avgPct: mean(v) })).sort((a, b) => b.n - a.n),
    equity,
  };
}
